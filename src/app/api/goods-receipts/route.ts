import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";
import { GoodsReceipt, GoodsReceiptItem, Product } from "@/types";

export const dynamic = "force-dynamic";

// GET: ADMIN and TOVAR_QABUL_QILUVCHI only
export async function GET(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req, ["ADMIN", "TOVAR_QABUL_QILUVCHI"]);
    if (error || !user) {
      return NextResponse.json(
        {
          success: false,
          error: error?.message || "Kassirlar tovar kirimlarini ko‘ra olmaydi",
        },
        { status: error?.status || 403 }
      );
    }

    const receipts = await DBStore.getGoodsReceipts();
    return NextResponse.json({ success: true, receipts });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// POST: ADMIN and TOVAR_QABUL_QILUVCHI only
export async function POST(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req, ["ADMIN", "TOVAR_QABUL_QILUVCHI"]);
    if (error || !user) {
      return NextResponse.json(
        {
          success: false,
          error: error?.message || "Xavfsizlik: Kassir tovar kirimini amalga oshira olmaydi!",
        },
        { status: error?.status || 403 }
      );
    }

    const body = await req.json();
    const { supplier, invoiceNumber, note, items } = body;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ success: false, error: "Kirim qilish uchun kamida bitta tovar kiriting" }, { status: 400 });
    }

    const receiptItems: GoodsReceiptItem[] = [];
    let totalQty = 0;
    const now = new Date().toISOString();

    for (const item of items) {
      const name = (item.name || "").trim();
      const sku = (item.sku || "").trim().toUpperCase();
      const barcode = (item.barcode || "").trim();
      const size = (item.size || "M").trim().toUpperCase();
      const color = (item.color || "Standart").trim();
      const qty = Number(item.qty || 0);
      const costPrice = Number(item.costPrice || 0);

      if (!name || qty <= 0) {
        return NextResponse.json(
          { success: false, error: `Tovar nomi va miqdorini to‘g‘ri kiriting: ${name || "Nomsiz"}` },
          { status: 400 }
        );
      }

      totalQty += qty;

      // Find existing product by barcode, SKU or (name + size + color)
      let targetProduct: Product | null = null;
      if (barcode) {
        targetProduct = await DBStore.getProductByBarcode(barcode);
      }
      if (!targetProduct && sku) {
        targetProduct = await DBStore.getProductBySku(sku);
      }
      if (!targetProduct) {
        targetProduct = await DBStore.findProductVariant(name, size, color);
      }

      if (targetProduct) {
        // Auto increment stock with ledger tracking
        await DBStore.recordStockMovement({
          productId: targetProduct._id,
          delta: qty,
          movementType: "GOODS_RECEIPT",
          reason: `Tovar kirimi: ${invoiceNumber?.trim() || "KIR"}`,
          referenceId: invoiceNumber?.trim() || "KIRIM",
          userId: user._id,
          userName: user.name,
          userRole: user.role,
        });
        if (costPrice > 0) {
          await DBStore.updateProduct(targetProduct._id, { cost: costPrice });
        }
        receiptItems.push({
          productId: targetProduct._id,
          name: targetProduct.name,
          sku: targetProduct.sku,
          barcode: targetProduct.barcode,
          size: targetProduct.size,
          color: targetProduct.color,
          qty,
          costPrice: costPrice || targetProduct.cost,
        });
      } else {
        // Create new variant
        const generatedSku = sku || (`SKU-${Date.now().toString().slice(-4)}-${size}-${color.slice(0, 3)}`).toUpperCase();
        const generatedBarcode = barcode || ("478000" + Math.floor(100000 + Math.random() * 900000));
        const estimatedPrice = costPrice > 0 ? Math.round(costPrice * 1.4 / 1000) * 1000 : 100000;

        const newProd: Product = {
          _id: "prod_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
          name,
          sku: generatedSku,
          barcode: generatedBarcode,
          category: item.category || "Kiyim",
          size,
          color,
          price: Number(item.price || estimatedPrice),
          cost: costPrice,
          stock: qty, // initial stock
          sold: 0,
          minStock: 5,
          createdAt: now,
          updatedAt: now,
        };

        await DBStore.createProduct(newProd);

        await DBStore.createLedgerEntry({
          productId: newProd._id,
          productName: newProd.name,
          sku: newProd.sku,
          barcode: newProd.barcode,
          size: newProd.size,
          color: newProd.color,
          previousStock: 0,
          changeQty: qty,
          newStock: qty,
          movementType: "GOODS_RECEIPT",
          reason: `Yangi tovar kirimi: ${invoiceNumber?.trim() || "KIR"}`,
          referenceId: invoiceNumber?.trim() || "KIRIM",
          userId: user._id,
          userName: user.name,
          userRole: user.role,
          createdAt: now,
        });

        receiptItems.push({
          productId: newProd._id,
          name: newProd.name,
          sku: newProd.sku,
          barcode: newProd.barcode,
          size: newProd.size,
          color: newProd.color,
          qty,
          costPrice,
        });
      }
    }

    const docNum = "KIR-" + Math.floor(100000 + Math.random() * 900000);
    const receiptRecord: GoodsReceipt = {
      _id: "rec_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
      docNumber: docNum,
      invoiceNumber: invoiceNumber?.trim(),
      supplier: supplier?.trim() || "Yetkazib beruvchi",
      receiverId: user._id,
      receiverName: user.name,
      items: receiptItems,
      totalItems: totalQty,
      status: "confirmed",
      note: note?.trim(),
      createdAt: now,
      corrections: [],
    };

    await DBStore.createGoodsReceipt(receiptRecord);

    await DBStore.logAudit({
      userId: user._id,
      userName: user.name,
      userRole: user.role,
      action: `Tovar kirimi amalga oshirildi: ${docNum} (${totalQty} dona)`,
      entity: "goods_receipt",
      entityId: receiptRecord._id,
      newValue: {
        docNumber: docNum,
        supplier: receiptRecord.supplier,
        itemsCount: totalQty,
        receiver: user.name,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Tovar kirimi muvaffaqiyatli saqlandi va ombor qoldig‘i oshirildi",
      receipt: receiptRecord,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
