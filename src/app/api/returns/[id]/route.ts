import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { user, error } = await checkAuth(req);
    if (error || !user) {
      return NextResponse.json({ success: false, error: error?.message || "Ruxsatsiz" }, { status: error?.status || 401 });
    }

    if (user.role === "TOVAR_QABUL_QILUVCHI") {
      return NextResponse.json(
        { success: false, error: "Tovar qabul qiluvchi xodimga qaytarishlar bo‘limi yopiq" },
        { status: 403 }
      );
    }

    const { id } = await params;
    if (!id) {
      return NextResponse.json({ success: false, error: "Qaytarish ID ko‘rsatilmadi" }, { status: 400 });
    }

    let returnRecord = await DBStore.getReturnById(id);
    if (!returnRecord) {
      returnRecord = await DBStore.getReturnByReturnNumber(id);
    }

    if (!returnRecord) {
      return NextResponse.json({ success: false, error: "Qaytarish hujjati topilmadi" }, { status: 404 });
    }

    // Role check: Kassir faqat o'z kassasidagi qaytarishlarni ko'ra oladi
    if (user.role === "KASSIR" && user.registerId && returnRecord.registerId !== user.registerId) {
      return NextResponse.json(
        { success: false, error: "Xavfsizlik: Siz faqat o‘z kassangizning qaytarish hujjatini ko‘ra olasiz" },
        { status: 403 }
      );
    }

    return NextResponse.json({ success: true, returnRecord });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
