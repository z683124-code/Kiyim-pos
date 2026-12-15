import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user, error } = await checkAuth(req, ["ADMIN", "KASSIR"]);
    if (error || !user) {
      return NextResponse.json(
        { success: false, error: error?.message || "Ruxsatsiz" },
        { status: error?.status || 401 }
      );
    }

    const { id } = await context.params;
    const card = await DBStore.getBonusCardById(id);
    if (!card) {
      return NextResponse.json(
        { success: false, error: "Bonus karta topilmadi" },
        { status: 404 }
      );
    }

    const [allSales, transactions] = await Promise.all([
      DBStore.getSales(undefined, { includeTest: true }),
      DBStore.getBonusTransactions(card._id, 100),
    ]);

    const sales = allSales.filter(
      (s) => s.bonusCardId === card._id || s.bonusCardNumber === card.cardNumber
    );

    return NextResponse.json({
      success: true,
      card,
      sales,
      transactions,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
