import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { user, error } = await checkAuth(req);
    if (error || !user) {
      return NextResponse.json(
        { success: false, error: error?.message || "Ruxsatsiz kirish" },
        { status: error?.status || 401 }
      );
    }

    if (user.role === "TOVAR_QABUL_QILUVCHI") {
      return NextResponse.json(
        { success: false, error: "Ruxsat etilmagan rol" },
        { status: 403 }
      );
    }

    const { id } = await params;
    if (!id) {
      return NextResponse.json(
        { success: false, error: "Chek ID ko‘rsatilmadi" },
        { status: 400 }
      );
    }

    const sale = await DBStore.getSaleById(id);
    if (!sale) {
      return NextResponse.json(
        { success: false, error: "Sotuv cheki topilmadi" },
        { status: 404 }
      );
    }

    // Role check: Kassir faqat o'z kassasidagi chekni qayta chop eta oladi
    if (user.role === "KASSIR" && user.registerId && sale.registerId !== user.registerId) {
      return NextResponse.json(
        { success: false, error: "Xavfsizlik: Siz boshqa kassaning chekini chop eta olmaysiz" },
        { status: 403 }
      );
    }

    const currentCount = sale.reprintCount || 0;
    const newCount = currentCount + 1;
    const now = new Date().toISOString();

    const updatedSale = await DBStore.updateSale(id, {
      isReprint: true,
      reprintCount: newCount,
      lastReprintedAt: now,
    });

    if (!updatedSale) {
      return NextResponse.json(
        { success: false, error: "Chek ma'lumotlarini yangilashda xatolik" },
        { status: 500 }
      );
    }

    // Audit log
    await DBStore.logAudit({
      userId: user._id,
      userName: user.name,
      userRole: user.role,
      action: `DUBLIKAT CHEK CHOP ETILDI: ${sale.receiptNumber} (${newCount}-marta)`,
      entity: "receipt",
      entityId: sale._id,
      oldValue: {
        reprintCount: currentCount,
        isReprint: !!sale.isReprint,
      },
      newValue: {
        receiptNumber: sale.receiptNumber,
        registerName: sale.registerName,
        total: sale.total,
        reprintCount: newCount,
        isReprint: true,
        lastReprintedAt: now,
        reprintedBy: user.name,
      },
    });

    return NextResponse.json({
      success: true,
      message: `Dublikat chek qayta chop etish uchun ro'yxatga olindi (${newCount}-nusxa)`,
      sale: updatedSale,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Server xatosi" },
      { status: 500 }
    );
  }
}
