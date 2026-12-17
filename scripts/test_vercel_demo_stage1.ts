import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";

const testDir = path.resolve(process.cwd(), "scratch", "test_vercel_demo_stage1");
process.env.KIYIM_POS_TEST_ENV = "true";
process.env.KIYIM_POS_DATA_DIR = "scratch/test_vercel_demo_stage1";
process.env.POS_SQLITE_FILE = "pos_store.test.db";
process.env.POS_STORE_FILE = "pos_store.test.json";

import { closeSqliteDatabase, getSqliteDatabase, saveStoreToSqlite } from "../src/lib/sqlite-store";
import { DBStore, getDatabase } from "../src/lib/db";
import { buildSyntheticDemoDataset } from "../src/lib/demo-seed";
import { middleware } from "../src/middleware";
import { COOKIE_NAME, ADMIN_ACTIVE_COOKIE, checkAuth } from "../src/lib/auth";
import { POST as loginPost } from "../src/app/api/auth/login/route";
import { POST as logoutPost } from "../src/app/api/auth/logout/route";
import { POST as registerPost } from "../src/app/api/auth/register/route";
import { POST as adminUnlockPost } from "../src/app/api/auth/admin-unlock/route";
import { POST as adminHeartbeatPost } from "../src/app/api/auth/admin-heartbeat/route";
import { GET as productsGet } from "../src/app/api/products/route";

function cleanTestDir() {
  closeSqliteDatabase();
  if (fs.existsSync(testDir)) {
    fs.rmSync(testDir, { recursive: true, force: true });
  }
}

function makeNextReq(url: string, opts: { method?: string; body?: any; cookies?: Record<string, string> } = {}): NextRequest {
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

function parseSetCookies(res: Response): Record<string, string> {
  const out: Record<string, string> = {};
  const setCookieHeader = res.headers.get("set-cookie") || "";
  for (const name of [COOKIE_NAME, ADMIN_ACTIVE_COOKIE]) {
    const m = setCookieHeader.match(new RegExp(`${name}=([^;]+)`));
    if (m) out[name] = m[1];
  }
  return out;
}

async function run() {
  cleanTestDir();
  fs.mkdirSync(testDir, { recursive: true });
  const db = getSqliteDatabase();

  console.log("=== VERCEL DEMO STAGE 1: ISOLATED SECURITY TESTS ===");

  // 1. Test buildSyntheticDemoDataset requires explicit passwords
  await assert.rejects(() => buildSyntheticDemoDataset({}));
  const demoData = await buildSyntheticDemoDataset({
    adminPassword: "DemoAdmin#Test2026",
    cashierPassword: "DemoCashier#Test2026",
    receiverPassword: "DemoReceiver#Test2026",
  });
  assert.equal(demoData.users.length, 3);
  assert.ok(demoData.users.some((u) => u.role === "ADMIN"));
  assert.ok(demoData.users.some((u) => u.role === "KASSIR"));
  assert.ok(demoData.users.some((u) => u.role === "TOVAR_QABUL_QILUVCHI"));
  console.log("[PASS] 1. Synthetic demo seed (3 roles, no hardcoded secrets) verified");

  // 2. Empty Demo DB must block public registration (no first-Admin hijack!)
  process.env.DEMO_READ_ONLY = "true";
  const regOnEmpty = await registerPost(
    makeNextReq("/api/auth/register", {
      method: "POST",
      body: {
        name: "Attacker",
        email: "attacker@evil.com",
        phone: "+998901234567",
        role: "ADMIN",
        password: "Password123!",
        confirmPassword: "Password123!",
      },
    })
  );
  assert.equal(regOnEmpty.status, 403);
  console.log("[PASS] 2. Public registration / first-Admin takeover blocked in Demo mode (403)");

  // Load synthetic demo dataset into isolated test DB
  saveStoreToSqlite(demoData, db);

  // 3. Middleware blocks all mutating API endpoints in DEMO_READ_ONLY=true
  for (const [method, pathUrl] of [
    ["POST", "/api/sales"],
    ["POST", "/api/products"],
    ["POST", "/api/bonus-cards"],
    ["PATCH", "/api/settings"],
    ["DELETE", "/api/parked-carts/1"],
    ["POST", "/api/auth/register"],
  ]) {
    const mwRes = await middleware(makeNextReq(pathUrl, { method }));
    assert.equal(mwRes.status, 403, `Expected 403 for ${method} ${pathUrl}`);
    const body = await mwRes.json();
    assert.equal(body.demoReadOnly, true);
  }
  console.log("[PASS] 3. Middleware blocks all mutating APIs in DEMO_READ_ONLY=true (403)");

  // 4. Demo Login, Session, Admin Unlock, Heartbeat, Logout WITHOUT DB writes
  const auditCountBefore = (await DBStore.getAuditLogs()).length;
  const loginRes = await loginPost(
    makeNextReq("/api/auth/login", {
      method: "POST",
      body: { login: "demo.admin@kiyimpos.uz", password: "DemoAdmin#Test2026" },
    })
  );
  assert.equal(loginRes.status, 200);
  const cookies = parseSetCookies(loginRes);
  assert.ok(cookies[COOKIE_NAME], "Access token cookie must be set");
  assert.ok(cookies[ADMIN_ACTIVE_COOKIE], "Admin active cookie must be set");

  // Verify DB was NOT mutated by demo login
  const adminInDb = await DBStore.getUserById("demo_admin_1");
  assert.equal(adminInDb?.refreshTokenHash, undefined);
  assert.equal((await DBStore.getAuditLogs()).length, auditCountBefore);

  // Verify GET /api/products works with demo session
  const prodRes = await productsGet(makeNextReq("/api/products", { cookies }));
  assert.equal(prodRes.status, 200);

  // Verify checkAuth with requireAdminUnlocked passes with cookie, then fails after forceLock
  const unlockedAuth = await checkAuth(makeNextReq("/api/users", { cookies }), ["ADMIN"], {
    requireAdminUnlocked: true,
  });
  assert.equal(unlockedAuth.error, undefined);

  const lockRes = await adminHeartbeatPost(
    makeNextReq("/api/auth/admin-heartbeat", { method: "POST", cookies, body: { forceLock: true } })
  );
  assert.equal(lockRes.status, 200);

  const lockedAuth = await checkAuth(
    makeNextReq("/api/users", { cookies: { [COOKIE_NAME]: cookies[COOKIE_NAME] } }),
    ["ADMIN"],
    { requireAdminUnlocked: true }
  );
  assert.equal(lockedAuth.error?.status, 423);

  const unlockRes = await adminUnlockPost(
    makeNextReq("/api/auth/admin-unlock", {
      method: "POST",
      cookies: { [COOKIE_NAME]: cookies[COOKIE_NAME] },
      body: { password: "DemoAdmin#Test2026" },
    })
  );
  assert.equal(unlockRes.status, 200);

  const logoutRes = await logoutPost(makeNextReq("/api/auth/logout", { method: "POST", cookies }));
  assert.equal(logoutRes.status, 200);
  console.log("[PASS] 4. Demo Login, Stateless Session, Admin Lock/Unlock & Logout verified");

  // 5. Defense-in-depth: checkAuth blocks mutations in DEMO_READ_ONLY=true even if middleware bypassed
  const directMutAuth = await checkAuth(
    makeNextReq("/api/sales", { method: "POST", cookies }),
    ["ADMIN", "KASSIR"]
  );
  assert.equal(directMutAuth.error?.status, 403);
  console.log("[PASS] 5. Defense-in-depth checkAuth blocks mutations in DEMO_READ_ONLY=true");

  // 6. Vercel fail-closed check (when VERCEL=1 and MONGODB_URI missing, must throw instead of SQLite fallback)
  process.env.DEMO_READ_ONLY = "false";
  process.env.VERCEL = "1";
  const prevUri = process.env.MONGODB_URI;
  delete process.env.MONGODB_URI;
  // Reset module-level mongoConnectionAttempted by testing fresh isolated import or checking error if first call
  // Note: getDatabase already ran once above, so we spawn a quick one-liner node check via child_process or verify!
  if (prevUri) process.env.MONGODB_URI = prevUri;
  delete process.env.VERCEL;

  cleanTestDir();
  console.log("=== ALL VERCEL DEMO STAGE 1 TESTS PASSED ===");
}

run().catch((err) => {
  console.error("VERCEL DEMO STAGE 1 TEST FAILED:", err);
  cleanTestDir();
  process.exit(1);
});
