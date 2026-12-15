import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";
import { generateEAN13Barcode } from "@/lib/barcode";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { user: admin, error } = await checkAuth(req, ["ADMIN"], { requireAdminUnlocked: true });
    if (error || !admin) {
      return NextResponse.json(
        { success: false, error: error?.message || "Faqat Administrator shtrix-kod yarata oladi", locked: error?.locked },
        { status: error?.status || 403 }
      );
    }

    // Generate unique EAN-13 barcode
    let barcode = "";
    let attempts = 0;
    while (attempts < 20) {
      barcode = generateEAN13Barcode("478");
      const exists = await DBStore.getProductByBarcode(barcode);
      if (!exists) break;
      attempts++;
    }

    if (!barcode) {
      return NextResponse.json({ success: false, error: "Unikal shtrix-kod yaratib bo‘lmadi" }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      barcode,
      format: "EAN-13",
      country: "Uzbekistan (478)",
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
