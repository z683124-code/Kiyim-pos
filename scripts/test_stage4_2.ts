import fs from "fs";
import path from "path";
import crypto from "crypto";
import { NextRequest } from "next/server";

const TEST_DIR = path.resolve(process.cwd(), "scratch", "stage4_2_test");
fs.mkdirSync(TEST_DIR, { recursive: true });
for (const f of fs.readdirSync(TEST_DIR)) {
  try {
    fs.unlinkSync(path.join(TEST_DIR, f));
  } catch {}
}

process.env.KIYIM_POS_TEST_ENV = "true";
process.env.KIYIM_POS_DATA_DIR = "scratch/stage4_2_test";
process.env.POS_SQLITE_FILE = "pos_store.stage4_2_test.db";
process.env.POS_STORE_FILE = "pos_store.stage4_2_test.json";

import { DBStore } from "../src/lib/db";
import { createAccessToken, hashPassword, toSafeUser } from "../src/lib/auth";
import { GET as excelExportGet } from "../src/app/api/excel/export/route";
import { uzDictionary, ruDictionary } from "../src/lib/i18n/dictionaries";
import { resolveTranslation } from "../src/lib/i18n/context";

function sha256(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex").toUpperCase();
}

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`[PASS] ${msg}`);
}

async function main() {
  const prodDb = path.join(process.cwd(), "data", "pos_store.db");
  const prodWal = path.join(process.cwd(), "data", "pos_store.db-wal");
  const prodJson = path.join(process.cwd(), "data", "pos_store.json");

  const hDbBefore = sha256(prodDb);
  const hWalBefore = sha256(prodWal);
  const hJsonBefore = sha256(prodJson);

  const now = new Date().toISOString();
  const pwHash = await hashPassword("TestPass123!");
  const admUser = await DBStore.createUser({
    _id: "adm_s42",
    name: "Stage42 Admin",
    login: "adm_s42@test.uz",
    email: "adm_s42@test.uz",
    passwordHash: pwHash,
    role: "ADMIN",
    isBlocked: false,
    isPendingApproval: false,
    mustChangePassword: false,
    refreshTokenHash: "test_refresh_s42",
    adminUnlockedAt: now,
    createdAt: now,
    updatedAt: now,
  });

  await DBStore.createProduct({
    _id: "prod_s42",
    name: "Stage42 Shim",
    sku: "S42-001",
    barcode: "478000888001",
    category: "Shim",
    size: "M",
    color: "Ko'k",
    cost: 90000,
    price: 180000,
    stock: 15,
    sold: 0,
    minStock: 3,
    createdAt: now,
    updatedAt: now,
  });

  const adminToken = createAccessToken(toSafeUser(admUser));

  // 1. Test Excel exports (inventory + products + regression)
  for (const type of ["inventory", "products", "ledger", "shifts", "sales", "returns", "write_offs", "analytics"]) {
    const req = new NextRequest(`http://localhost:3000/api/excel/export?type=${type}`, {
      method: "GET",
      headers: { Cookie: `kiyim_pos_token=${adminToken}` },
    });
    const res = await excelExportGet(req);
    const buf = Buffer.from(await res.arrayBuffer());
    const ct = res.headers.get("content-type") || "";
    assert(
      res.status === 200 &&
        ct.includes("spreadsheetml.sheet") &&
        buf.length > 100 &&
        buf[0] === 0x50 &&
        buf[1] === 0x4b,
      `Excel export type=${type} -> 200 OK, haqiqiy .xlsx (${buf.length} bayt)`
    );
  }

  // 2. UZ/RU Dictionary Parity & Fallback
  const uzKeys = Object.keys(uzDictionary);
  const ruKeys = Object.keys(ruDictionary);
  assert(uzKeys.length === ruKeys.length, `UZ va RU lug'atlar soni teng (${uzKeys.length} ta)`);
  assert(
    uzKeys.every((k) => Boolean(ruDictionary[k as keyof typeof ruDictionary])),
    "Barcha UZ kalitlariga mos RU tarjima mavjud"
  );
  assert(
    resolveTranslation("ru", "missing.key.check", "Zaxira") === "Zaxira",
    "Topilmagan kalitda xom kalit emas, zaxira matn qaytariladi"
  );

  // 3. Translation wiring in inner screens & modals
  const targets = [
    "src/app/admin/page.tsx",
    "src/app/cashier/page.tsx",
    "src/app/receiver/page.tsx",
    "src/components/ThermalReceiptModal.tsx",
    "src/components/ReturnReceiptModal.tsx",
  ];
  for (const rel of targets) {
    const code = fs.readFileSync(path.join(process.cwd(), rel), "utf8");
    assert(code.includes("useLanguage") && code.includes("t("), `${rel} ichida useLanguage() va t() ulangan`);
  }

  // 4. Production DB immutability
  assert(sha256(prodDb) === hDbBefore, `data/pos_store.db SHA-256 o'zgarmadi: ${hDbBefore}`);
  assert(sha256(prodWal) === hWalBefore, `data/pos_store.db-wal SHA-256 o'zgarmadi: ${hWalBefore}`);
  assert(sha256(prodJson) === hJsonBefore, `data/pos_store.json SHA-256 o'zgarmadi: ${hJsonBefore}`);

  console.log("\nSTAGE 4.2 BARCHA TESTLARI MUVAFFAQIYATLI O'TDI!");
}

main().catch((err) => {
  console.error("XATO:", err);
  process.exit(1);
});
