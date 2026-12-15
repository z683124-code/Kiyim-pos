import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";
import { parseScannerInput } from "@/lib/barcode";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  try {
    const { user, error } = await checkAuth(req);
    if (error || !user) {
      return NextResponse.json({ success: false, error: error?.message || "Ruxsatsiz" }, { status: error?.status || 401 });
    }

    const { code } = await params;
    const cleanCode = parseScannerInput(decodeURIComponent(code || ""));

    if (!cleanCode) {
      return NextResponse.json({ success: false, error: "Shtrix-kod kiritilmadi" }, { status: 400 });
    }

    // 1. Search by exact barcode
    let product = await DBStore.getProductByBarcode(cleanCode);

    // 2. Search by SKU if not found by barcode
    if (!product) {
      product = await DBStore.getProductBySku(cleanCode.toUpperCase());
    }

    // 3. Fallback: Search in all products (case-insensitive barcode match)
    if (!product) {
      const all = await DBStore.getProducts();
      product = all.find(
        (p) =>
          p.barcode.toLowerCase() === cleanCode.toLowerCase() ||
          p.sku.toLowerCase() === cleanCode.toLowerCase()
      ) || null;
    }

    if (!product) {
      return NextResponse.json(
        {
          success: false,
          error: `Shtrix-kod: "${cleanCode}" bo‘yicha mahsulot topilmadi`,
          searchedCode: cleanCode,
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      product: {
        _id: product._id,
        name: product.name,
        sku: product.sku,
        barcode: product.barcode,
        category: product.category,
        size: product.size,
        color: product.color,
        price: product.price,
        cost: product.cost,
        stock: product.stock,
        allowDiscount: product.allowDiscount !== false,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
