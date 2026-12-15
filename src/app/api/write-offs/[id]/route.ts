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

    if (user.role === "KASSIR") {
      return NextResponse.json(
        { success: false, error: "Xavfsizlik: Kassirlarga hisobdan chiqarish ma’lumotlarini ko‘rish taqiqlangan!" },
        { status: 403 }
      );
    }

    const { id } = await params;
    if (!id) {
      return NextResponse.json({ success: false, error: "Hisobdan chiqarish ID si ko‘rsatilmadi" }, { status: 400 });
    }

    let writeOffRecord = await DBStore.getWriteOffById(id);
    if (!writeOffRecord) {
      const all = await DBStore.getWriteOffs();
      writeOffRecord = all.find((w) => w.docNumber.toLowerCase() === id.toLowerCase()) || null;
    }

    if (!writeOffRecord) {
      return NextResponse.json({ success: false, error: "Hisobdan chiqarish hujjati topilmadi" }, { status: 404 });
    }

    return NextResponse.json({ success: true, writeOffRecord });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
