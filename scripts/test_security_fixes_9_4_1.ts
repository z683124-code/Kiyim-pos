// Ensure isolated test environment BEFORE importing db or auth
process.env.KIYIM_POS_TEST_ENV = "true";
(process.env as any).NODE_ENV = "test";
process.env.POS_STORE_FILE = "pos_store.test.json";

import { NextRequest } from "next/server";
import { DBStore } from "../src/lib/db";
import {
  hashPassword,
  comparePassword,
  createAccessToken,
  createRefreshToken,
  hashRefreshToken,
  toSafeUser,
  COOKIE_NAME,
} from "../src/lib/auth";
import { POST as changePasswordRoute } from "../src/app/api/auth/change-password/route";
import { sanitizeExcelCell } from "../src/lib/excel-sanitize";
import { appendSanitizedSheet, parseWorksheetToRows } from "../src/lib/excel-security";
import ExcelJS from "exceljs";
import { User } from "../src/types";

// ANSI colors for clean test output
const green = (s: string) => `\x1b[32m✔ ${s}\x1b[0m`;
const red = (s: string) => `\x1b[31m✖ ${s}\x1b[0m`;
const cyan = (s: string) => `\x1b[36mℹ ${s}\x1b[0m`;

let passed = 0;
let failed = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(green(message));
    passed++;
  } else {
    console.error(red(`FAILED: ${message}`));
    failed++;
  }
}

// Helper to create simulated authenticated NextRequest
function createAuthRequest(
  url: string,
  user: User,
  body?: any,
  useAuthHeader = false
): NextRequest {
  const safe = toSafeUser(user);
  const token = createAccessToken(safe);

  const headers: Record<string, string> = {
    "content-type": "application/json",
  };

  if (useAuthHeader) {
    headers["authorization"] = `Bearer ${token}`;
  } else {
    headers["cookie"] = `${COOKIE_NAME}=${token}`;
  }

  return new NextRequest(new URL(url, "http://localhost:3000"), {
    method: "POST",
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

async function runTests() {
  console.log(cyan("========================================================="));
  console.log(cyan("KIYIM POS — STAGE 9.4.1 SECURITY FIXES VERIFICATION"));
  console.log(cyan("=========================================================\n"));

  console.log(cyan("--- FIX 1: PASSWORD CHANGE VERIFICATION TESTS ---"));

  // Create isolated test users in test database
  const regularUserPassword = "OriginalPassword123";
  const regularUserHash = await hashPassword(regularUserPassword);
  const rawRefreshToken = createRefreshToken({ _id: "test_sec_user_1", role: "KASSIR" });
  const refreshTokenHash = hashRefreshToken(rawRefreshToken);

  const regularUser: User = {
    _id: "test_sec_user_1",
    name: "Test Kassir Regular",
    login: "test_kassir_sec@pos.uz",
    email: "test_kassir_sec@pos.uz",
    phone: "+998901112233",
    role: "KASSIR",
    registerId: "reg_1",
    passwordHash: regularUserHash,
    isBlocked: false,
    isPendingApproval: false,
    mustChangePassword: false,
    refreshTokenHash,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  await DBStore.createUser(regularUser);

  const forcedUserPassword = "TempPassword123";
  const forcedUserHash = await hashPassword(forcedUserPassword);
  const forcedUser: User = {
    _id: "test_sec_user_2",
    name: "Test Receiver Forced",
    login: "test_receiver_forced@pos.uz",
    email: "test_receiver_forced@pos.uz",
    phone: "+998901112244",
    role: "TOVAR_QABUL_QILUVCHI",
    passwordHash: forcedUserHash,
    isBlocked: false,
    isPendingApproval: false,
    mustChangePassword: true, // Forced initial change
    refreshTokenHash,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  await DBStore.createUser(forcedUser);

  // 1. Missing current password rejected (HTTP 400)
  {
    const req = createAuthRequest("http://localhost:3000/api/auth/change-password", regularUser, {
      newPassword: "NewSecretPassword123",
      confirmPassword: "NewSecretPassword123",
      // currentPassword intentionally missing
    });
    const res = await changePasswordRoute(req);
    const data = await res.json();
    assert(
      res.status === 400 && data.success === false && data.error?.includes("Amaldagi parol"),
      "Test 1: Missing current password rejected with HTTP 400"
    );
  }

  // 2. Incorrect current password rejected (HTTP 400)
  {
    const req = createAuthRequest("http://localhost:3000/api/auth/change-password", regularUser, {
      currentPassword: "WrongPasswordEntered",
      newPassword: "NewSecretPassword123",
      confirmPassword: "NewSecretPassword123",
    });
    const res = await changePasswordRoute(req);
    const data = await res.json();
    assert(
      res.status === 400 && data.success === false && data.error?.includes("Amaldagi parol noto‘g‘ri"),
      "Test 2: Incorrect current password rejected with HTTP 400"
    );
  }

  // 3. Correct current password accepted (HTTP 200)
  {
    const req = createAuthRequest("http://localhost:3000/api/auth/change-password", regularUser, {
      currentPassword: regularUserPassword,
      newPassword: "ValidNewPassword456",
      confirmPassword: "ValidNewPassword456",
    });
    const res = await changePasswordRoute(req);
    const data = await res.json();
    assert(
      res.status === 200 && data.success === true,
      "Test 3: Correct current password accepted with HTTP 200"
    );
  }

  // 4. Forced password change still works under its intended authorization
  {
    const req = createAuthRequest("http://localhost:3000/api/auth/change-password", forcedUser, {
      newPassword: "PermanentSecurePassword789",
      confirmPassword: "PermanentSecurePassword789",
      // currentPassword not required when mustChangePassword === true
    });
    const res = await changePasswordRoute(req);
    const data = await res.json();
    assert(
      res.status === 200 && data.success === true,
      "Test 4: Forced password change works under intended authorization"
    );

    // Verify user in DB has mustChangePassword: false now
    const updatedForced = await DBStore.getUserById(forcedUser._id);
    assert(
      updatedForced?.mustChangePassword === false,
      "Test 4b: Forced password change cleared mustChangePassword flag in DB"
    );
  }

  // 5. New password shorter than 8 characters rejected (HTTP 400)
  {
    const req = createAuthRequest("http://localhost:3000/api/auth/change-password", regularUser, {
      currentPassword: "ValidNewPassword456",
      newPassword: "short",
      confirmPassword: "short",
    });
    const res = await changePasswordRoute(req);
    const data = await res.json();
    assert(
      res.status === 400 && data.success === false && data.error?.includes("kamida 8 belgi"),
      "Test 5: New password shorter than 8 characters rejected with HTTP 400"
    );
  }

  // 6. Valid new password accepted
  {
    const req = createAuthRequest("http://localhost:3000/api/auth/change-password", regularUser, {
      currentPassword: "ValidNewPassword456",
      newPassword: "BrandNewSecurePassword2026",
      confirmPassword: "BrandNewSecurePassword2026",
    });
    const res = await changePasswordRoute(req);
    const data = await res.json();
    assert(
      res.status === 200 && data.success === true,
      "Test 6: Valid new password (>= 8 chars) accepted"
    );
  }

  // 7. Old password no longer works after successful change
  {
    const updatedUser = await DBStore.getUserById(regularUser._id);
    const oldMatches = await comparePassword(regularUserPassword, updatedUser!.passwordHash);
    const intermediateMatches = await comparePassword("ValidNewPassword456", updatedUser!.passwordHash);
    assert(
      !oldMatches && !intermediateMatches,
      "Test 7: Old passwords no longer match user passwordHash"
    );
  }

  // 8. New password works after successful change
  {
    const updatedUser = await DBStore.getUserById(regularUser._id);
    const newMatches = await comparePassword("BrandNewSecurePassword2026", updatedUser!.passwordHash);
    assert(
      newMatches === true,
      "Test 8: New password matches updated user passwordHash"
    );
  }

  // 9. Unauthorized request rejected (HTTP 401)
  {
    // Request without auth token or cookie
    const req = new NextRequest(new URL("http://localhost:3000/api/auth/change-password"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        currentPassword: "any",
        newPassword: "AnyNewPassword123",
        confirmPassword: "AnyNewPassword123",
      }),
    });
    const res = await changePasswordRoute(req);
    const data = await res.json();
    assert(
      res.status === 401 && data.success === false,
      "Test 9: Unauthorized request rejected with HTTP 401"
    );
  }

  console.log(cyan("\n--- FIX 2: EXCEL FORMULA INJECTION TESTS ---"));

  // 1. =SUM(1,2) is exported as text, not a formula
  {
    const input = "=SUM(1,2)";
    const sanitized = sanitizeExcelCell(input);
    assert(
      sanitized === "'=SUM(1,2)",
      "Test 1: '=SUM(1,2)' is safely escaped with leading single quote"
    );
  }

  // 2. +cmd is safe
  {
    const input = "+cmd|' /C calc'!A0";
    const sanitized = sanitizeExcelCell(input);
    assert(
      sanitized.startsWith("'+cmd"),
      "Test 2: '+cmd' is safely escaped with leading single quote"
    );
  }

  // 3. -1+2 is safe as untrusted text
  {
    const input = "-1+2";
    const sanitized = sanitizeExcelCell(input);
    assert(
      sanitized === "'-1+2",
      "Test 3: '-1+2' is safely escaped as untrusted text"
    );
  }

  // 4. @SUM(A1:A2) is safe
  {
    const input = "@SUM(A1:A2)";
    const sanitized = sanitizeExcelCell(input);
    assert(
      sanitized === "'@SUM(A1:A2)",
      "Test 4: '@SUM(A1:A2)' is safely escaped with leading single quote"
    );
  }

  // 5. Tab-prefixed text is safe
  {
    const input = "\tDangerousTabCommand";
    const sanitized = sanitizeExcelCell(input);
    assert(
      sanitized.startsWith("'\t"),
      "Test 5: Tab-prefixed text is safely escaped with leading single quote"
    );
  }

  // 6. Normal Uzbek text remains unchanged
  {
    const texts = [
      "Classic oversize futbolka",
      "Ko‘k sport shim",
      "Kassa 1",
      "Naqd pul",
      "Mijoz fikrini o‘zgartirdi",
      "TSH-001-BLK-L",
      "478000100001",
    ];
    let allUntouched = true;
    for (const t of texts) {
      if (sanitizeExcelCell(t) !== t) {
        allUntouched = false;
        console.error(`Changed unexpectedly: ${t} -> ${sanitizeExcelCell(t)}`);
      }
    }
    assert(allUntouched, "Test 6: Normal Uzbek text, SKU, and barcodes remain completely unchanged");
  }

  // 7. Numeric totals remain numeric
  {
    const num1 = 129000;
    const num2 = 0;
    const num3 = -5000; // Negative difference in cash
    const res1 = sanitizeExcelCell(num1);
    const res2 = sanitizeExcelCell(num2);
    const res3 = sanitizeExcelCell(num3);
    assert(
      typeof res1 === "number" && res1 === 129000 &&
      typeof res2 === "number" && res2 === 0 &&
      typeof res3 === "number" && res3 === -5000,
      "Test 7: Numeric totals remain native JavaScript numbers"
    );
  }

  // 8. Existing export formats and worksheets still work
  {
    const sampleProductRow = {
      "№": 1,
      "Mahsulot nomi": "=DangerousName()",
      "Kategoriya": "Futbolka",
      "SKU": "TSH-001",
      "Sotuv narxi (so‘m)": 129000,
      "Tannarx (so‘m)": 70000,
      "Ombordagi qoldiq (dona)": 18,
    };
    const workbook = new ExcelJS.Workbook();
    appendSanitizedSheet(workbook, "Products", [sampleProductRow]);
    const arrayBuffer = await workbook.xlsx.writeBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Read it back from buffer to verify ExcelJS compatibility
    const readWb = new ExcelJS.Workbook();
    await readWb.xlsx.load(buffer as any);
    const readSheet = readWb.getWorksheet("Products")!;
    const { rows: readRows } = parseWorksheetToRows(readSheet);

    assert(
      readRows.length === 1 &&
      String(readRows[0]["Mahsulot nomi"]).includes("=DangerousName()") &&
      readRows[0]["Sotuv narxi (so‘m)"] === 129000 &&
      readRows[0]["Kategoriya"] === "Futbolka",
      "Test 8: ExcelJS generates and parses sanitized worksheets correctly"
    );
  }

  console.log(cyan("\n========================================================="));
  console.log(cyan(`TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`));
  console.log(cyan("========================================================="));

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error(red("Unexpected test error:"), err);
  process.exit(1);
});
