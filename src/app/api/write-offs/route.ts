import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";
import { WriteOffRecord, WriteOffItem, WriteOffReason, Product } from "@/types";

export const dynamic = "force-dynamic";

let globalWriteOffLock: Promise<any> = Promise.resolve();

export async function GET(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req);
    if (error || !user) {
      return NextResponse.json({ success: false, error: error?.message || "Ruxsatsiz" }, { status: error?.status || 401 });
    }

    // Role Security: Kassir cannot view write-offs
    if (user.role === "KASSIR") {
      return NextResponse.json(
        { success: false, error: "Xavfsizlik: Kassirlarga hisobdan chiqarish ma’lumotlarini ko‘rish taqiqlangan!" },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const dateFrom = searchParams.get("dateFrom") || undefined;
    const dateTo = searchParams.get("dateTo") || undefined;
    const authorId = searchParams.get("authorId") || undefined;

    const writeOffs = await DBStore.getWriteOffs({
      dateFrom,
      dateTo,
      authorId,
    });

    return NextResponse.json({ success: true, writeOffs });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req);
    if (error || !user) {
      return NextResponse.json({ success: false, error: error?.message || "Ruxsatsiz" }, { status: error?.status || 401 });
    }

    // Role Security: Only ADMIN and TOVAR_QABUL_QILUVCHI can write off products
    if (user.role === "KASSIR") {
      return NextResponse.json(
        {
          success: false,
          error: "Xavfsizlik: Kassirlarga mahsulotlarni hisobdan chiqarish mutlaqo taqiqlangan! Faqat Admin yoki Tovar qabul qiluvchi mas’ul.",
        },
        { status: 403 }
      );
    }

    const body = await req.json();
    const {
      items,
      generalReason = "nuqson",
      note,
      clientWriteOffId,
    } = body;

    // 1. Idempotency Check (Replay Protection)
    if (clientWriteOffId && typeof clientWriteOffId === "string" && clientWriteOffId.trim()) {
      const existing = await DBStore.getWriteOffByClientWriteOffId(clientWriteOffId.trim());
      if (existing) {
        return NextResponse.json({
          success: true,
          message: "Hisobdan chiqarish allaqachon bajarilgan (Idempotent takror)",
          writeOffRecord: existing,
          isIdempotentReplay: true,
        });
      }
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { success: false, error: "Hisobdan chiqariladigan mahsulotlar ro‘yxati bo‘sh bo‘lishi mumkin emas" },
        { status: 400 }
      );
    }

    // Critical section with mutex lock to prevent concurrent write-off overselling
    const currentTicket = (async () => {
      await globalWriteOffLock;

      const writeOffItems: WriteOffItem[] = [];
      let totalCostAmount = 0;
      let totalItemsCount = 0;

      // 2. Validate all products and stock availability
      for (const item of items) {
        const prod = await DBStore.getProductById(item.productId);
        if (!prod) {
          return { error: `Mahsulot topilmadi: ${item.name || item.productId}`, status: 400 };
        }

        const qty = Number(item.qty ?? item.quantity ?? 0);
        if (qty <= 0) {
          return { error: `Hisobdan chiqarish miqdori 0 dan katta bo‘lishi kerak: ${prod.name}`, status: 400 };
        }

        if (prod.stock < qty) {
          return {
            error: `Omborda yetarli qoldiq yo‘q! ${prod.name} (${prod.size}, ${prod.color}). Mavjud: ${prod.stock} dona, hisobdan chiqarilmoqchi: ${qty} dona.`,
            status: 400,
          };
        }

        const costPrice = prod.cost || 0;
        const totalCost = costPrice * qty;
        totalCostAmount += totalCost;
        totalItemsCount += qty;

        writeOffItems.push({
          productId: prod._id,
          name: prod.name,
          sku: prod.sku,
          barcode: prod.barcode,
          size: prod.size,
          color: prod.color,
          currentStock: prod.stock,
          qty,
          costPrice,
          totalCost,
          reason: item.reason || generalReason,
          note: item.note ? String(item.note).trim() : undefined,
        });
      }

      // 3. Generate docNumber and save record
      const docNumber = "WO-" + Math.floor(100000 + Math.random() * 900000);
      const now = new Date().toISOString();

      const writeOffRecord: WriteOffRecord = {
        _id: "wo_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
        docNumber,
        items: writeOffItems,
        totalItemsCount,
        totalCostAmount,
        generalReason: generalReason as WriteOffReason,
        note: note ? String(note).trim() : undefined,
        authorId: user._id,
        authorName: user.name,
        authorRole: user.role,
        clientWriteOffId: clientWriteOffId ? String(clientWriteOffId).trim() : undefined,
        createdAt: now,
      };

      // 4. Atomically decrement stock and record inventory ledger entries
      for (const it of writeOffItems) {
        await DBStore.recordStockMovement({
          productId: it.productId,
          delta: -it.qty,
          movementType: "WRITE_OFF",
          reason: `Hisobdan chiqarish: ${docNumber} (${it.reason})`,
          referenceId: docNumber,
          userId: user._id,
          userName: user.name,
          userRole: user.role,
        });
      }

      await DBStore.createWriteOff(writeOffRecord);

      return { writeOffRecord };
    })();

    globalWriteOffLock = currentTicket.catch(() => {});
    const executionResult = await currentTicket;

    if (executionResult.error) {
      return NextResponse.json({ success: false, error: executionResult.error }, { status: executionResult.status });
    }

    const writeOffRecord = executionResult.writeOffRecord!;

    // Audit Log
    await DBStore.logAudit({
      userId: user._id,
      userName: user.name,
      userRole: user.role,
      action: `MAHSULOT HISOBDAN CHIQARILDI: ${writeOffRecord.docNumber} (${writeOffRecord.generalReason})`,
      entity: "write_off",
      entityId: writeOffRecord._id,
      newValue: {
        docNumber: writeOffRecord.docNumber,
        totalItemsCount: writeOffRecord.totalItemsCount,
        totalCostAmount: writeOffRecord.totalCostAmount,
        generalReason: writeOffRecord.generalReason,
        items: writeOffRecord.items.map((i) => `${i.name} x${i.qty} (${i.reason})`),
      },
    });

    return NextResponse.json({
      success: true,
      message: `Mahsulotlar muvaffaqiyatli hisobdan chiqarildi (${writeOffRecord.docNumber})`,
      writeOffRecord,
      writeOff: writeOffRecord,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
