import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";
import { Product } from "@/types";

export const dynamic = "force-dynamic";

// GET: Authenticated users can list/search products
export async function GET(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req);
    if (error || !user) {
      return NextResponse.json({ success: false, error: error?.message || "Ruxsatsiz" }, { status: error?.status || 401 });
    }

    const { searchParams } = new URL(req.url);
    const query = searchParams.get("query")?.toLowerCase().trim() || "";
    const category = searchParams.get("category");
    const barcode = searchParams.get("barcode");

    let products = await DBStore.getProducts();

    if (barcode) {
      const found = products.find(p => p.barcode === barcode.trim());
      return NextResponse.json({ success: true, product: found || null });
    }

    if (category && category !== "Barchasi") {
      products = products.filter(p => p.category === category);
    }

    if (query) {
      products = products.filter(p =>
        (p.name + " " + p.sku + " " + p.barcode + " " + p.color + " " + p.size)
          .toLowerCase()
          .includes(query)
      );
    }

    return NextResponse.json({ success: true, products });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// POST: ADMIN only can create new products with variant specs
export async function POST(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req, ["ADMIN"], { requireAdminUnlocked: true });
    if (error || !user) {
      return NextResponse.json(
        {
          success: false,
          error: error?.message || "Faqat Administrator yangi mahsulot qo‘sha oladi",
          locked: error?.locked,
        },
        { status: error?.status || 403 }
      );
    }

    const body = await req.json();
    const { name, sku, barcode, category, size, color, price, cost, stock, minStock, allowDiscount } = body;

    if (!name || !sku || price === undefined) {
      return NextResponse.json({ success: false, error: "Nomi, SKU va sotuv narxini to‘ldiring" }, { status: 400 });
    }

    // Check SKU or Barcode conflicts
    const existingSku = await DBStore.getProductBySku(sku);
    if (existingSku) {
      return NextResponse.json({ success: false, error: "Ushbu SKU (artikul) allaqachon mavjud" }, { status: 400 });
    }

    const finalBarcode = (barcode || "").trim() || ("478000" + Math.floor(100000 + Math.random() * 900000));
    const existingBarcode = await DBStore.getProductByBarcode(finalBarcode);
    if (existingBarcode) {
      return NextResponse.json({ success: false, error: `Ushbu shtrix-kod (${finalBarcode}) allaqachon mavjud` }, { status: 400 });
    }
    const now = new Date().toISOString();

    const newProduct: Product = {
      _id: "prod_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
      name: name.trim(),
      sku: sku.trim().toUpperCase(),
      barcode: finalBarcode,
      category: category || "Futbolka",
      size: size?.trim().toUpperCase() || "M",
      color: color?.trim() || "Standart",
      price: Number(price),
      cost: Number(cost || 0),
      stock: Number(stock || 0),
      sold: 0,
      minStock: Number(minStock || 5),
      allowDiscount: allowDiscount !== false,
      createdAt: now,
      updatedAt: now,
    };

    await DBStore.createProduct(newProduct);

    await DBStore.logAudit({
      userId: user._id,
      userName: user.name,
      userRole: "ADMIN",
      action: `Yangi mahsulot qo‘shildi: ${newProduct.name} (${newProduct.size}, ${newProduct.color})`,
      entity: "product",
      entityId: newProduct._id,
      newValue: newProduct,
    });

    return NextResponse.json({
      success: true,
      message: "Mahsulot muvaffaqiyatli saqlandi",
      product: newProduct,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
