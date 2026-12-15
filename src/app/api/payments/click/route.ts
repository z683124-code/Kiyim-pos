import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { DBStore } from "@/lib/db";

export const dynamic = "force-dynamic";

const isProd = process.env.NODE_ENV === "production";

// Secret key resolver with strict production enforcement
function getClickSecretKey(): string | null {
  const secret = process.env.CLICK_SECRET_KEY;
  if (!secret) {
    if (isProd) {
      return null; // Production fails closed: never use mock secret!
    }
    // Safe mock string for explicit non-production/test environments only
    return "kiyim_pos_click_mock_secret_key";
  }
  return secret;
}

function getClickServiceId(): string | null {
  const serviceId = process.env.CLICK_SERVICE_ID;
  if (!serviceId) {
    if (isProd) {
      return null; // Production fails closed
    }
    return "kiyim_pos_service";
  }
  return serviceId;
}

// In-memory transaction registry for Click idempotency and verification
interface ClickTransactionRecord {
  click_trans_id: string;
  merchant_trans_id: string;
  amount: number;
  status: "prepared" | "completed" | "cancelled";
  createdAt: string;
  completedAt?: string;
}

const clickTransactions = new Map<string, ClickTransactionRecord>();

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";
    let body: any = {};

    if (contentType.includes("application/json")) {
      body = await req.json();
    } else {
      const formData = await req.formData();
      body = Object.fromEntries(formData.entries());
    }

    const {
      click_trans_id,
      service_id,
      click_paydoc_id,
      merchant_trans_id,
      amount,
      action,
      error,
      error_note,
      sign_time,
      sign_string,
      is_sandbox,
    } = body;

    // 1. Production Provider Configuration Check (Fail Closed)
    const secretKey = getClickSecretKey();
    const configuredServiceId = getClickServiceId();

    if (!secretKey || !configuredServiceId) {
      return NextResponse.json({
        error: -8,
        error_note: "Provider configuration missing in production (CLICK_SECRET_KEY / CLICK_SERVICE_ID not configured)",
      });
    }

    // 2. Click Request Action: 0 = Prepare, 1 = Complete
    if (action === undefined || action === null || isNaN(Number(action))) {
      return NextResponse.json({
        error: -3,
        error_note: "Action not found",
      });
    }
    const actionNum = Number(action);
    if (actionNum !== 0 && actionNum !== 1) {
      return NextResponse.json({
        error: -3,
        error_note: "Action not found",
      });
    }

    // 3. Basic Parameter Validation
    if (!click_trans_id || !merchant_trans_id || amount === undefined || amount === null) {
      return NextResponse.json({
        error: -8,
        error_note: "Error in request from click (missing required fields)",
      });
    }

    const parsedAmount = Number(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      return NextResponse.json({
        error: -2,
        error_note: "Incorrect parameter amount",
      });
    }

    // 4. Strict MD5 Signature Verification
    // Security Rule: In production, signature is ALWAYS MANDATORY and cannot be bypassed via is_sandbox!
    const isSandboxAllowed = !isProd && (process.env.PAYMENT_SANDBOX_ENABLED === "true" || process.env.KIYIM_POS_TEST_ENV === "true");
    const isBypassRequested = is_sandbox === true || is_sandbox === "true";

    if (isProd && isBypassRequested) {
      // Reject attempt to bypass signature verification in production
      return NextResponse.json({
        error: -1,
        error_note: "SIGN CHECK FAILED: Sandbox bypass is strictly forbidden in production!",
      });
    }

    const mustVerifySignature = isProd || !isSandboxAllowed || !isBypassRequested;

    if (mustVerifySignature) {
      if (!sign_string || typeof sign_string !== "string") {
        return NextResponse.json({
          error: -1,
          error_note: "SIGN CHECK FAILED: sign_string is required!",
        });
      }

      const merchantPrepareId = body.merchant_prepare_id || "";
      const expectedSignStr = `${click_trans_id}${service_id || configuredServiceId}${secretKey}${merchant_trans_id}${
        actionNum === 1 ? merchantPrepareId : ""
      }${amount}${actionNum}${sign_time}`;

      const calculatedSign = crypto.createHash("md5").update(expectedSignStr).digest("hex");

      if (sign_string.toLowerCase() !== calculatedSign.toLowerCase()) {
        return NextResponse.json({
          error: -1,
          error_note: "SIGN CHECK FAILED!",
        });
      }
    }

    // 5. ACTION 0: PREPARE
    if (actionNum === 0) {
      const existing = clickTransactions.get(String(click_trans_id));
      if (existing) {
        if (existing.status === "completed") {
          return NextResponse.json({
            click_trans_id: Number(click_trans_id) || click_trans_id,
            merchant_trans_id,
            merchant_prepare_id: click_trans_id,
            error: -4,
            error_note: "Already paid",
          });
        }
        // Return existing prepare state (Idempotent)
        return NextResponse.json({
          click_trans_id: Number(click_trans_id) || click_trans_id,
          merchant_trans_id,
          merchant_prepare_id: String(click_trans_id),
          error: 0,
          error_note: "Success",
        });
      }

      // Register prepared transaction
      clickTransactions.set(String(click_trans_id), {
        click_trans_id: String(click_trans_id),
        merchant_trans_id: String(merchant_trans_id),
        amount: parsedAmount,
        status: "prepared",
        createdAt: new Date().toISOString(),
      });

      await DBStore.logAudit({
        userId: "system_click",
        userName: "Click Payment Gateway",
        userRole: "ADMIN",
        action: `Click Prepare: Transaction ${click_trans_id} prepared for Order ${merchant_trans_id} (${parsedAmount.toLocaleString()} so‘m)`,
        entity: "payment",
        entityId: String(click_trans_id),
      });

      return NextResponse.json({
        click_trans_id: Number(click_trans_id) || click_trans_id,
        merchant_trans_id,
        merchant_prepare_id: String(click_trans_id),
        error: 0,
        error_note: "Success",
      });
    }

    // 6. ACTION 1: COMPLETE
    if (actionNum === 1) {
      const existing = clickTransactions.get(String(click_trans_id));

      // In Click protocol, Complete requires prior Prepare record
      if (!existing && !isSandboxAllowed) {
        return NextResponse.json({
          error: -6,
          error_note: "Transaction does not exist",
        });
      }

      // Idempotency: If already completed, return success without re-crediting
      if (existing && existing.status === "completed") {
        return NextResponse.json({
          click_trans_id: Number(click_trans_id) || click_trans_id,
          merchant_trans_id,
          merchant_confirm_id: String(click_trans_id),
          error: 0,
          error_note: "Already confirmed (Idempotent)",
        });
      }

      // Check amount match
      if (existing && existing.amount !== parsedAmount) {
        return NextResponse.json({
          error: -2,
          error_note: "Incorrect parameter amount",
        });
      }

      // Mark transaction as completed
      const nowIso = new Date().toISOString();
      clickTransactions.set(String(click_trans_id), {
        click_trans_id: String(click_trans_id),
        merchant_trans_id: String(merchant_trans_id),
        amount: parsedAmount,
        status: "completed",
        createdAt: existing?.createdAt || nowIso,
        completedAt: nowIso,
      });

      await DBStore.logAudit({
        userId: "system_click",
        userName: "Click Payment Gateway",
        userRole: "ADMIN",
        action: `Click Complete: Transaction ${click_trans_id} successfully paid for Order ${merchant_trans_id} (${parsedAmount.toLocaleString()} so‘m)`,
        entity: "payment",
        entityId: String(click_trans_id),
      });

      return NextResponse.json({
        click_trans_id: Number(click_trans_id) || click_trans_id,
        merchant_trans_id,
        merchant_confirm_id: String(click_trans_id),
        error: 0,
        error_note: "Success",
      });
    }

    return NextResponse.json({
      error: -3,
      error_note: "Action not found",
    });
  } catch (err: any) {
    return NextResponse.json({
      error: -7,
      error_note: "Internal server error: " + err.message,
    });
  }
}
