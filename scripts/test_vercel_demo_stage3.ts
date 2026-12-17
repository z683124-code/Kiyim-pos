import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import jwt from "jsonwebtoken";
import { NextRequest } from "next/server";

const testDir = path.resolve(process.cwd(), "scratch", "test_vercel_demo_stage3");
process.env.KIYIM_POS_TEST_ENV = "true";
process.env.KIYIM_POS_DATA_DIR = "scratch/test_vercel_demo_stage3";
process.env.POS_SQLITE_FILE = "pos_store.test.db";
process.env.POS_STORE_FILE = "pos_store.test.json";

import { closeSqliteDatabase, getSqliteDatabase, saveStoreToSqlite } from "../src/lib/sqlite-store";
import { DBStore, getDatabase } from "../src/lib/db";
import { buildSyntheticDemoDataset } from "../src/lib/demo-seed";
import { COOKIE_NAME, REFRESH_COOKIE_NAME, JWT_REFRESH_SECRET } from "../src/lib/auth";
import { POST as loginPost } from "../src/app/api/auth/login/route";
import { POST as refreshPost } from "../src/app/api/auth/refresh/route";

function cleanTestDir() {
  closeSqliteDatabase();
  if (fs.existsSync(testDir)) {
    fs.rmSync(testDir, { recursive: true, force: true });
  }
}

function makeReq(url: string, opts: { method?: string; body?: any; cookies?: Record<string, string> } = {}): NextRequest {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (opts.cookies && Object.keys(opts.cookies).length > 0) {
    headers["cookie"] = Object.entries(opts.cookies)
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }
  return new NextRequest(`http://localhost:3000${url}`, {
    method: opts.method || "GET",
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
}

function extractCookieValue(res: Response, name: string): string {
  const header = res.headers.get("set-cookie") || "";
  const m = header.match(new RegExp(`${name}=([^;]+)`));
  return m ? m[1] : "";
}

async function run() {
  cleanTestDir();
  fs.mkdirSync(testDir, { recursive: true });
  const db = getSqliteDatabase();

  const demoData = await buildSyntheticDemoDataset({
    adminPassword: "DemoAdmin#Test2026",
    cashierPassword: "DemoCashier#Test2026",
    receiverPassword: "DemoReceiver#Test2026",
  });
  // Add a blocked demo user for test #5
  demoData.users.push({
    ...demoData.users[1],
    _id: "demo_blocked_1",
    login: "blocked@kiyimpos.uz",
    email: "blocked@kiyimpos.uz",
    isBlocked: true,
  });
  saveStoreToSqlite(demoData, db);

  process.env.DEMO_READ_ONLY = "true";
  console.log("=== VERCEL DEMO STAGE 3: REFRESH & DB RETRY TESTS ===");

  // 1. Demo login succeeds
  const loginRes = await loginPost(
    makeReq("/api/auth/login", {
      method: "POST",
      body: { login: "demo.cashier@kiyimpos.uz", password: "DemoCashier#Test2026" },
    })
  );
  assert.equal(loginRes.status, 200);
  const accessCookie = extractCookieValue(loginRes, COOKIE_NAME);
  const refreshCookie = extractCookieValue(loginRes, REFRESH_COOKIE_NAME);
  assert.ok(accessCookie);
  assert.ok(refreshCookie);
  console.log("[PASS] 1. Demo login succeeded");

  // 2 & 3. Demo refresh succeeds without writing to DB and without re-issuing refresh cookie
  const auditBefore = (await DBStore.getAuditLogs()).length;
  const refreshRes = await refreshPost(
    makeReq("/api/auth/refresh", {
      method: "POST",
      cookies: { [REFRESH_COOKIE_NAME]: refreshCookie },
    })
  );
  assert.equal(refreshRes.status, 200);
  const refreshBody = await refreshRes.json();
  assert.ok(refreshBody.token);
  const newAccessCookie = extractCookieValue(refreshRes, COOKIE_NAME);
  const rotatedRefreshCookie = extractCookieValue(refreshRes, REFRESH_COOKIE_NAME);
  assert.ok(newAccessCookie);
  assert.equal(rotatedRefreshCookie, ""); // Original refresh token expiry preserved!

  const cashierInDb = await DBStore.getUserById("demo_cashier_1");
  assert.equal(cashierInDb?.refreshTokenHash, undefined);
  assert.equal((await DBStore.getAuditLogs()).length, auditBefore);
  console.log("[PASS] 2 & 3. Demo refresh succeeded without DB write & preserved refresh expiry");

  // 4. Invalid or expired refresh token rejected (401)
  const invalidRes = await refreshPost(
    makeReq("/api/auth/refresh", {
      method: "POST",
      cookies: { [REFRESH_COOKIE_NAME]: "invalid.jwt.token" },
    })
  );
  assert.equal(invalidRes.status, 401);

  const expiredToken = jwt.sign(
    { _id: "demo_cashier_1", role: "KASSIR" },
    JWT_REFRESH_SECRET,
    { expiresIn: -10 }
  );
  const expiredRes = await refreshPost(
    makeReq("/api/auth/refresh", {
      method: "POST",
      cookies: { [REFRESH_COOKIE_NAME]: expiredToken },
    })
  );
  assert.equal(expiredRes.status, 401);
  console.log("[PASS] 4. Invalid & expired refresh tokens rejected (401)");

  // 5. Blocked user cannot refresh (401)
  const blockedToken = jwt.sign(
    { _id: "demo_blocked_1", role: "KASSIR" },
    JWT_REFRESH_SECRET,
    { expiresIn: "1h" }
  );
  const blockedRes = await refreshPost(
    makeReq("/api/auth/refresh", {
      method: "POST",
      cookies: { [REFRESH_COOKIE_NAME]: blockedToken },
    })
  );
  assert.equal(blockedRes.status, 401);
  console.log("[PASS] 5. Blocked user refresh rejected (401)");

  // 8. Desktop/local mode still works
  delete process.env.VERCEL;
  const localDbRes = await getDatabase();
  assert.equal(localDbRes.isMongoConnected, false);
  console.log("[PASS] 8. Desktop/local mode fallback works as expected");

  cleanTestDir();
  console.log("=== ALL VERCEL DEMO STAGE 3 TESTS PASSED ===");
}

run().catch((err) => {
  console.error("STAGE 3 TEST FAILED:", err);
  cleanTestDir();
  process.exit(1);
});
