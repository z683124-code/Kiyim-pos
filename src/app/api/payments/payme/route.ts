import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";

export const dynamic = "force-dynamic";

const isProd = process.env.NODE_ENV === "production";

// Payme secret key resolver with strict production enforcement
function getPaymeSecretKey(): string | null {
  const secret = process.env.PAYME_SECRET_KEY;
  if (!secret) {
    if (isProd) {
      return null; // Production fails closed: never use mock secret!
    }
    return "kiyim_pos_payme_mock_secret_key";
  }
  return secret;
}

interface PaymeTx {
  id: string; // payme transaction id
  time: number;
  state: number; // 1 = created, 2 = performed, -1 = cancelled, -2 = cancelled after perform
  amount: number;
  account: Record<string, any>;
  create_time: number;
  perform_time: number;
  cancel_time: number;
  reason: number | null;
}

const paymeTransactions = new Map<string, PaymeTx>();

function paymeError(id: any, code: number, messageEn: string, messageRu: string, messageUz: string) {
  return NextResponse.json({
    jsonrpc: "2.0",
    id,
    error: {
      code,
      message: {
        ru: messageRu,
        uz: messageUz,
        en: messageEn,
      },
    },
  });
}

export async function POST(req: NextRequest) {
  try {
    const secretKey = getPaymeSecretKey();

    // 1. Production Provider Configuration Check (Fail Closed)
    if (isProd && !secretKey) {
      return paymeError(0, -32504, "Insufficient privilege (Provider secret missing in production)", "Недостаточно привилегий", "Ruxsat yetarli emas");
    }

    // 2. Strict HTTP Basic Authorization Check
    const authHeader = req.headers.get("authorization");
    const isSandboxAllowed = !isProd && (process.env.PAYMENT_SANDBOX_ENABLED === "true" || process.env.KIYIM_POS_TEST_ENV === "true");

    let isAuthorized = false;

    if (authHeader && authHeader.startsWith("Basic ")) {
      try {
        const base64 = authHeader.slice(6).trim();
        const decoded = Buffer.from(base64, "base64").toString("utf-8");
        const colonIdx = decoded.indexOf(":");
        if (colonIdx !== -1) {
          const login = decoded.slice(0, colonIdx);
          const key = decoded.slice(colonIdx + 1);

          if (login === "Paycom" && secretKey && key === secretKey) {
            isAuthorized = true;
          }
        }
      } catch {
        isAuthorized = false;
      }
    }

    const body = await req.json().catch(() => ({}));
    const { id, method, params } = body;

    // Sandbox check: only valid if explicitly running in non-production test environment
    const isBypassRequested = params?.is_sandbox === true || params?.is_sandbox === "true";
    if (isProd && isBypassRequested) {
      return paymeError(id || 0, -32504, "Insufficient privilege: Sandbox bypass forbidden in production", "Недостаточно привилегий", "Ruxsat yetarli emas");
    }

    if (!isAuthorized) {
      if (!isSandboxAllowed || !isBypassRequested) {
        return paymeError(id || 0, -32504, "Insufficient privilege", "Недостаточно привилегий", "Ruxsat yetarli emas");
      }
    }

    if (!method) {
      return paymeError(id, -32600, "Invalid Request", "Неверный запрос", "Noto‘g‘ri so‘rov");
    }

    // 3. METHOD: CheckPerformTransaction
    if (method === "CheckPerformTransaction") {
      const { amount, account } = params || {};
      const numAmount = Number(amount);
      if (!numAmount || isNaN(numAmount) || numAmount <= 0) {
        return paymeError(id, -31001, "Invalid amount", "Неверная сумма", "Noto‘g‘ri summa");
      }

      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: {
          allow: true,
          detail: {
            receipt_type: 0,
            items: [
              {
                title: "Kiyim POS xarid to‘lovi",
                price: numAmount,
                count: 1,
                code: "00000000000000000",
                vat_percent: 0,
                package_code: "123456",
              },
            ],
          },
        },
      });
    }

    // 4. METHOD: CreateTransaction
    if (method === "CreateTransaction") {
      const { id: txId, time, amount, account } = params || {};
      const numAmount = Number(amount);

      if (!txId || !numAmount || isNaN(numAmount) || numAmount <= 0) {
        return paymeError(id, -31001, "Invalid amount or params", "Неверная сумма или параметры", "Noto‘g‘ri summa yoki parametrlar");
      }

      const existing = paymeTransactions.get(String(txId));
      if (existing) {
        // Idempotency: If transaction is still in created state (1), return existing
        if (existing.state === 1) {
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            result: {
              create_time: existing.create_time,
              transaction: existing.id,
              state: existing.state,
            },
          });
        }
        // If already performed or cancelled, cannot re-create
        return paymeError(id, -31008, "Transaction already finished", "Сделка уже завершена", "Tranzaksiya allaqachon yakunlangan");
      }

      const now = Date.now();
      const newTx: PaymeTx = {
        id: String(txId),
        time: Number(time) || now,
        state: 1,
        amount: numAmount,
        account: account || {},
        create_time: now,
        perform_time: 0,
        cancel_time: 0,
        reason: null,
      };
      paymeTransactions.set(String(txId), newTx);

      await DBStore.logAudit({
        userId: "system_payme",
        userName: "Payme Payment Gateway",
        userRole: "ADMIN",
        action: `Payme CreateTransaction: Transaction ${txId} created (${numAmount.toLocaleString()} tiyin)`,
        entity: "payment",
        entityId: String(txId),
      });

      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: {
          create_time: newTx.create_time,
          transaction: newTx.id,
          state: 1,
        },
      });
    }

    // 5. METHOD: PerformTransaction
    if (method === "PerformTransaction") {
      const { id: txId } = params || {};
      const tx = paymeTransactions.get(String(txId));

      if (!tx) {
        return paymeError(id, -31003, "Transaction not found", "Транзакция не найдена", "Tranzaksiya topilmadi");
      }

      // If already performed (state 2), return existing result (Idempotent)
      if (tx.state === 2) {
        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            transaction: tx.id,
            perform_time: tx.perform_time,
            state: tx.state,
          },
        });
      }

      // If in created state (1), transition to performed (2)
      if (tx.state === 1) {
        tx.state = 2;
        tx.perform_time = Date.now();
        paymeTransactions.set(String(txId), tx);

        await DBStore.logAudit({
          userId: "system_payme",
          userName: "Payme Payment Gateway",
          userRole: "ADMIN",
          action: `Payme PerformTransaction: Transaction ${txId} successfully performed (${tx.amount.toLocaleString()} tiyin)`,
          entity: "payment",
          entityId: String(txId),
        });

        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            transaction: tx.id,
            perform_time: tx.perform_time,
            state: tx.state,
          },
        });
      }

      // If cancelled (-1 or -2), cannot perform
      return paymeError(id, -31008, "Cannot perform transaction", "Невозможно выполнить", "Amalni bajarib bo‘lmaydi");
    }

    // 6. METHOD: CheckTransaction
    if (method === "CheckTransaction") {
      const { id: txId } = params || {};
      const tx = paymeTransactions.get(String(txId));

      if (!tx) {
        return paymeError(id, -31003, "Transaction not found", "Транзакция не найдена", "Tranzaksiya topilmadi");
      }

      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: {
          create_time: tx.create_time,
          perform_time: tx.perform_time,
          cancel_time: tx.cancel_time,
          transaction: tx.id,
          state: tx.state,
          reason: tx.reason,
        },
      });
    }

    // 7. METHOD: CancelTransaction
    if (method === "CancelTransaction") {
      const { id: txId, reason } = params || {};
      const tx = paymeTransactions.get(String(txId));

      if (!tx) {
        return paymeError(id, -31003, "Transaction not found", "Транзакция не найдена", "Tranzaksiya topilmadi");
      }

      // If already cancelled, return existing cancel state (Idempotent)
      if (tx.state === -1 || tx.state === -2) {
        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            transaction: tx.id,
            cancel_time: tx.cancel_time,
            state: tx.state,
          },
        });
      }

      if (tx.state === 1) {
        tx.state = -1;
      } else if (tx.state === 2) {
        tx.state = -2;
      }
      tx.cancel_time = Date.now();
      tx.reason = Number(reason) || 1;
      paymeTransactions.set(String(txId), tx);

      await DBStore.logAudit({
        userId: "system_payme",
        userName: "Payme Payment Gateway",
        userRole: "ADMIN",
        action: `Payme CancelTransaction: Transaction ${txId} cancelled (state: ${tx.state}, reason: ${tx.reason})`,
        entity: "payment",
        entityId: String(txId),
      });

      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: {
          transaction: tx.id,
          cancel_time: tx.cancel_time,
          state: tx.state,
        },
      });
    }

    return paymeError(id, -32601, "Method not found", "Метод не найден", "Metod topilmadi");
  } catch (err: any) {
    return paymeError(0, -32400, err.message, "Системная ошибка", "Tizim xatosi");
  }
}
