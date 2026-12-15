import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";
import { GoodsReceipt, GoodsReceiptItem, Product } from "@/types";
import {
  MAX_EXCEL_ROWS,
  parseWorksheetToRows,
  validateExcelUploadBuffer,
} from "@/lib/excel-security";

export const dynamic = "force-dynamic";

interface ValidatedImportRow {
  name: string;
  sku: string;
  barcode: string;
  size: string;
  color: string;
  qty: number;
  costPrice: number;
  category: string;
}

export async function POST(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req, ["ADMIN", "TOVAR_QABUL_QILUVCHI"]);
    if (error || !user) {
      return NextResponse.json(
        { success: false, error: error?.message || "Xavfsizlik: Kassirlarga tovar import qilish taqiqlangan" },
        { status: error?.status || 403 }
      );
    }

    let parsedRows: Record<string, any>[] = [];
    let supplierName = "Excel orqali import";

    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file") as File | null;
      if (!file) {
        return NextResponse.json({ success: false, error: "Excel fayl yuklanmadi" }, { status: 400 });
      }
      const supplierField = formData.get("supplier") as string | null;
      if (supplierField) supplierName = supplierField.trim() || supplierName;

      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      // Pre-parser security checks: file size <= 10MB, extension, MIME, magic bytes, ZIP bomb & structure
      const validation = validateExcelUploadBuffer(buffer, file.name, file.type);
      if (!validation.valid) {
        return NextResponse.json({ success: false, error: validation.error }, { status: 400 });
      }

      const workbook = new ExcelJS.Workbook();
      try {
        await workbook.xlsx.load(buffer as any);
      } catch {
        return NextResponse.json(
          { success: false, error: "Excel faylni o‘qib bo‘lmadi. Fayl buzilgan yoki noto‘g‘ri formatda." },
          { status: 400 }
        );
      }

      const worksheet = workbook.worksheets[0];
      if (!worksheet) {
        return NextResponse.json(
          { success: false, error: "Excel faylda ishchi varaq (sheet) topilmadi" },
          { status: 400 }
        );
      }

      const { rows, error: parseError } = parseWorksheetToRows(worksheet, MAX_EXCEL_ROWS);
      if (parseError) {
        return NextResponse.json({ success: false, error: parseError }, { status: 400 });
      }
      parsedRows = rows;
    } else {
      let body: any;
      try {
        body = await req.json();
      } catch {
        return NextResponse.json({ success: false, error: "Noto‘g‘ri JSON so‘rov" }, { status: 400 });
      }
      if (body.supplier) supplierName = String(body.supplier).trim() || supplierName;
      if (!Array.isArray(body.rows)) {
        return NextResponse.json({ success: false, error: "Qatorlar massivi yuborilmadi" }, { status: 400 });
      }
      if (body.rows.length > MAX_EXCEL_ROWS) {
        return NextResponse.json(
          { success: false, error: `Qatorlar soni maksimal ${MAX_EXCEL_ROWS} ta chegaradan oshib ketdi.` },
          { status: 400 }
        );
      }
      parsedRows = body.rows;
    }

    if (!parsedRows || parsedRows.length === 0) {
      return NextResponse.json({ success: false, error: "Excel faylda ma’lumotlar topilmadi" }, { status: 400 });
    }

    // Phase 1: Validate ALL rows BEFORE performing any database mutation (prevents partial writes)
    const validatedRows: ValidatedImportRow[] = [];
    const seenBarcodes = new Set<string>();

    for (let i = 0; i < parsedRows.length; i++) {
      const raw = parsedRows[i];
      if (!raw || typeof raw !== "object") {
        return NextResponse.json(
          { success: false, error: `${i + 2}-qatorda noto‘g‘ri ma’lumot tuzilmasi.` },
          { status: 400 }
        );
      }

      const rawName = raw["Mahsulot nomi"] ?? raw["Nomi"] ?? raw["Name"] ?? raw["Mahsulot"];
      const name = String(rawName ?? "").trim();
      const sku = String(raw["SKU"] ?? raw["Artikul"] ?? raw["Artikuli"] ?? raw["Kod"] ?? "").trim().toUpperCase();
      const barcode = String(raw["Shtrix-kod"] ?? raw["Shtrixkod"] ?? raw["Barcode"] ?? "").trim();
      const size = String(raw["Razmer"] ?? raw["Size"] ?? raw["O‘lchami"] ?? raw["O‘lcham"] ?? raw["Olcham"] ?? "M").trim().toUpperCase() || "M";
      const color = String(raw["Rang"] ?? raw["Color"] ?? raw["Rangi"] ?? "Standart").trim() || "Standart";
      const category = String(raw["Kategoriya"] ?? raw["Category"] ?? "Kiyim").trim() || "Kiyim";

      const rawQty = raw["Miqdor"] ?? raw["Soni"] ?? raw["Qty"] ?? raw["Dona"];
      const rawCost = raw["Tannarx"] ?? raw["Kelish narxi"] ?? raw["Cost"] ?? raw["Narx"];

      // Require product name
      if (!name) {
        return NextResponse.json(
          { success: false, error: `${i + 2}-qatorda mahsulot nomi ko‘rsatilmagan.` },
          { status: 400 }
        );
      }

      // Validate quantity strictly
      const qty = Number(rawQty);
      if (rawQty === "" || rawQty === undefined || rawQty === null || !Number.isFinite(qty) || !Number.isInteger(qty) || qty <= 0) {
        return NextResponse.json(
          { success: false, error: `${i + 2}-qatorda ("${name}") miqdor musbat butun son bo‘lishi shart.` },
          { status: 400 }
        );
      }

      // Validate costPrice strictly if provided
      let costPrice = 0;
      if (rawCost !== "" && rawCost !== undefined && rawCost !== null) {
        costPrice = Number(rawCost);
        if (!Number.isFinite(costPrice) || costPrice < 0) {
          return NextResponse.json(
            { success: false, error: `${i + 2}-qatorda ("${name}") tannarx manfiy bo‘lmagan haqiqiy son bo‘lishi shart.` },
            { status: 400 }
          );
        }
      }

      // Reject duplicate barcodes in the same import batch
      if (barcode) {
        if (seenBarcodes.has(barcode)) {
          return NextResponse.json(
            { success: false, error: `Faylda takroriy shtrix-kod aniqlandi: ${barcode}` },
            { status: 400 }
          );
        }
        seenBarcodes.add(barcode);
      }

      validatedRows.push({
        name,
        sku,
        barcode,
        size,
        color,
        qty,
        costPrice,
        category,
      });
    }

    if (validatedRows.length === 0) {
      return NextResponse.json(
        { success: false, error: "Yaroqli tovar qatorlari topilmadi. Ustunlar nomini tekshiring: Nomi, SKU, Shtrix-kod, Razmer, Rang, Miqdor, Tannarx" },
        { status: 400 }
      );
    }

    // Phase 2: All rows validated — apply updates to DBStore
    const receiptItems: GoodsReceiptItem[] = [];
    let totalQty = 0;
    const now = new Date().toISOString();

    for (const row of validatedRows) {
      totalQty += row.qty;

      let targetProduct: Product | null = null;
      if (row.barcode) {
        targetProduct = await DBStore.getProductByBarcode(row.barcode);
      }
      if (!targetProduct && row.sku) {
        targetProduct = await DBStore.getProductBySku(row.sku);
      }
      if (!targetProduct) {
        targetProduct = await DBStore.findProductVariant(row.name, row.size, row.color);
      }

      if (targetProduct) {
        await DBStore.adjustProductStock(targetProduct._id, row.qty);
        if (row.costPrice > 0) {
          await DBStore.updateProduct(targetProduct._id, { cost: row.costPrice });
        }
        receiptItems.push({
          productId: targetProduct._id,
          name: targetProduct.name,
          sku: targetProduct.sku,
          barcode: targetProduct.barcode,
          size: targetProduct.size,
          color: targetProduct.color,
          qty: row.qty,
          costPrice: row.costPrice || targetProduct.cost,
        });
      } else {
        const generatedSku =
          row.sku || `SKU-${Date.now().toString().slice(-4)}-${row.size}-${row.color.slice(0, 3)}`.toUpperCase();
        const generatedBarcode = row.barcode || "478000" + Math.floor(100000 + Math.random() * 900000);
        const price = row.costPrice > 0 ? Math.round((row.costPrice * 1.4) / 1000) * 1000 : 120000;

        const newProd: Product = {
          _id: "prod_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
          name: row.name,
          sku: generatedSku,
          barcode: generatedBarcode,
          category: row.category,
          size: row.size,
          color: row.color,
          price,
          cost: row.costPrice,
          stock: row.qty,
          sold: 0,
          minStock: 5,
          createdAt: now,
          updatedAt: now,
        };

        await DBStore.createProduct(newProd);

        receiptItems.push({
          productId: newProd._id,
          name: newProd.name,
          sku: newProd.sku,
          barcode: newProd.barcode,
          size: newProd.size,
          color: newProd.color,
          qty: row.qty,
          costPrice: row.costPrice,
        });
      }
    }

    const docNum = "KIR-XLS-" + Math.floor(100000 + Math.random() * 900000);
    const receiptRecord: GoodsReceipt = {
      _id: "rec_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
      docNumber: docNum,
      supplier: supplierName,
      receiverId: user._id,
      receiverName: user.name,
      items: receiptItems,
      totalItems: totalQty,
      status: "confirmed",
      note: "Excel fayl orqali avtomatik import qilindi",
      createdAt: now,
      corrections: [],
    };

    await DBStore.createGoodsReceipt(receiptRecord);

    await DBStore.logAudit({
      userId: user._id,
      userName: user.name,
      userRole: user.role,
      action: `Excel fayldan tovarlar import qilindi: ${docNum} (${totalQty} dona, ${receiptItems.length} tur)`,
      entity: "goods_receipt",
      entityId: receiptRecord._id,
      newValue: {
        docNumber: docNum,
        totalItems: totalQty,
        typesCount: receiptItems.length,
      },
    });

    return NextResponse.json({
      success: true,
      message: `Excel muvaffaqiyatli import qilindi: ${receiptItems.length} turdagi jami ${totalQty} dona tovar omborga qabul qilindi.`,
      receipt: receiptRecord,
    });
  } catch {
    return NextResponse.json(
      { success: false, error: "Excel import jarayonida ichki xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
