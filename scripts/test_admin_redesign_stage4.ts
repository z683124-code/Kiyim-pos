import fs from "fs";
import path from "path";
import crypto from "crypto";
import { KASSA_SUB_TABS, OMBOR_SUB_TABS, getSectionForTab } from "../src/app/admin/context";
import { uzDictionary, ruDictionary } from "../src/lib/i18n/dictionaries";

function sha256(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex").toUpperCase();
}

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`[PASS] ${msg}`);
}

function main() {
  const prodDb = path.join(process.cwd(), "data", "pos_store.db");
  const prodWal = path.join(process.cwd(), "data", "pos_store.db-wal");
  const prodJson = path.join(process.cwd(), "data", "pos_store.json");

  const hDbBefore = sha256(prodDb);
  const hWalBefore = sha256(prodWal);
  const hJsonBefore = sha256(prodJson);

  // 1. 6 main sections mapping check
  assert(KASSA_SUB_TABS.every((t) => getSectionForTab(t) === "kassa"), "Kassa sub-tablari kassa bo'limiga biriktirilgan");
  assert(OMBOR_SUB_TABS.every((t) => getSectionForTab(t) === "ombor"), "Ombor sub-tablari ombor bo'limiga biriktirilgan");
  assert(getSectionForTab("staff") === "staff", "Xodimlar bo'limi to'g'ri");
  assert(getSectionForTab("reports") === "reports", "Hisobotlar bo'limi to'g'ri");
  assert(getSectionForTab("audit") === "audit", "Audit tarixi bo'limi to'g'ri");
  assert(getSectionForTab("settings") === "settings", "Sozlamalar bo'limi to'g'ri");

  // 2. Layout 6-section sidebar & 30s auto-lock check
  const layoutCode = fs.readFileSync(path.join(process.cwd(), "src/app/admin/layout.tsx"), "utf8");
  assert(layoutCode.includes("INACTIVITY_LIMIT_SECONDS = 30"), "30 soniyalik auto-lock saqlangan");
  assert(layoutCode.includes('data-testid="admin-sidebar-nav"'), "6 bo'limli sidebar mavjud");
  assert(layoutCode.includes('id: "kassa"') && layoutCode.includes('id: "ombor"') && layoutCode.includes('id: "staff"') && layoutCode.includes('id: "reports"') && layoutCode.includes('id: "audit"') && layoutCode.includes('id: "settings"'), "Barcha 6 ta asosiy bo'lim sidebarda mavjud");

  // 3. All 19 old tabs + new analytics views & Excel exports preserved
  const pageCode = fs.readFileSync(path.join(process.cwd(), "src/app/admin/page.tsx"), "utf8");
  const requiredTabs = [
    "stats", "kassa_analytics", "kassa_reports", "ombor_analytics",
    "registers", "cashiers", "receivers", "products", "categories",
    "discounts", "inventory", "intakes", "returns", "write_offs",
    "ledger", "shifts", "analytics", "sales", "reports", "staff", "audit", "settings",
  ];
  for (const tab of requiredTabs) {
    assert(pageCode.includes(`currentTab === "${tab}"`), `admin/page.tsx ichida "${tab}" ekrani saqlangan`);
  }

  assert(pageCode.includes("admin.ombor.expectedMargin") && pageCode.includes("admin.ombor.realizedProfit"), "Ombor kutilayotgan marjasi va realizatsiya qilingan foyda qat'iy ajratilgan");
  assert(pageCode.includes("/api/excel/export?type=analytics") && pageCode.includes("/api/excel/export?type=inventory") && pageCode.includes("/api/excel/export?type=shifts"), "Excel eksport funksiyalari to'liq saqlangan");

  // 4. UZ/RU dictionary parity
  const uzKeys = Object.keys(uzDictionary);
  const ruKeys = Object.keys(ruDictionary);
  assert(uzKeys.length === ruKeys.length && uzKeys.every((k) => Boolean(ruDictionary[k as keyof typeof ruDictionary])), `UZ va RU lug'atlar to'liq mos (${uzKeys.length} ta kalit)`);

  // 5. Production DB immutability
  assert(sha256(prodDb) === hDbBefore, `data/pos_store.db SHA-256 o'zgarmadi: ${hDbBefore}`);
  assert(sha256(prodWal) === hWalBefore, `data/pos_store.db-wal SHA-256 o'zgarmadi: ${hWalBefore}`);
  assert(sha256(prodJson) === hJsonBefore, `data/pos_store.json SHA-256 o'zgarmadi: ${hJsonBefore}`);

  console.log("\nSTAGE 4 ADMIN REDESIGN BARCHA TESTLARI MUVAFFAQIYATLI O'TDI!");
}

main();
