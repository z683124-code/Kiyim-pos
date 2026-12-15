import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { checkAuth } from "@/lib/auth";
import {
  MAX_EXCEL_ROWS,
  parseWorksheetToRows,
  validateExcelUploadBuffer,
} from "@/lib/excel-security";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req, ["ADMIN", "TOVAR_QABUL_QILUVCHI"]);
    if (error || !user) {
      return NextResponse.json(
        { success: false, error: error?.message || "Ruxsat yo‘q" },
        { status: error?.status || 403 }
      );
    }

    const contentType = req.headers.get("content-type") || "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json(
        { success: false, error: "Faylni multipart/form-data formatida yuboring" },
        { status: 400 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ success: false, error: "Excel fayl yuklanmadi" }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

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

    if (rows.length === 0) {
      return NextResponse.json(
        { success: false, error: "Excel faylda qatorlar topilmadi" },
        { status: 400 }
      );
    }

    const parsed = rows.map((r, idx) => {
      const name = String(r["Mahsulot nomi"] || r["Nomi"] || r["Name"] || r["Mahsulot"] || "Import tovar").trim();
      const sku = String(r["SKU"] || r["Artikul"] || r["Kod"] || `SKU-${idx + 1}`).trim().toUpperCase();
      const barcode = String(
        r["Shtrix-kod"] || r["Barcode"] || `478${Math.floor(100000000 + Math.random() * 900000000)}`
      ).trim();
      const category = String(r["Kategoriya"] || r["Category"] || "Kiyim").trim();
      const color = String(r["Rang"] || r["Color"] || "Standart").trim();
      const size = String(r["O‘lcham"] || r["Razmer"] || r["Size"] || "M").trim();
      const qty = parseInt(String(r["Miqdor"] || r["Soni"] || r["Qty"] || 10), 10) || 10;
      const costPrice = parseFloat(String(r["Kelish narxi"] || r["Tannarx"] || r["Cost"] || 0)) || 0;
      const price =
        parseFloat(String(r["Sotish narxi"] || r["Narx"] || r["Price"] || 0)) ||
        (costPrice > 0 ? Math.round(costPrice * 1.5) : 100000);

      return {
        id: "excel_" + idx + "_" + Date.now(),
        name,
        sku,
        barcode,
        category,
        color,
        size,
        qty,
        costPrice,
        price,
      };
    });

    return NextResponse.json({
      success: true,
      items: parsed,
    });
  } catch {
    return NextResponse.json(
      { success: false, error: "Excel faylni tahlil qilishda ichki xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
