import fs from "fs";
import path from "path";
import crypto from "crypto";
import { uzDictionary, ruDictionary } from "../src/lib/i18n/dictionaries";
import { resolveTranslation, LOCALE_STORAGE_KEY } from "../src/lib/i18n/context";
import { money, formatDateTime, formatDate } from "../src/lib/format";

function sha256(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex").toUpperCase();
}

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`[PASS] ${msg}`);
}

function main() {
  const testDir = path.resolve(process.cwd(), "scratch", "stage4_3_test");
  fs.mkdirSync(testDir, { recursive: true });

  const prodJson = path.join(process.cwd(), "data", "pos_store.json");
  const hJsonBefore = sha256(prodJson);

  // 1. Dictionary completeness & uniqueness
  const uzKeys = Object.keys(uzDictionary);
  const ruKeys = Object.keys(ruDictionary);
  assert(uzKeys.length >= 240, `UZ lug'atida ${uzKeys.length} ta kalit mavjud`);
  assert(new Set(uzKeys).size === uzKeys.length, "UZ kalitlarida takrorlanish yo'q");
  assert(new Set(ruKeys).size === ruKeys.length, "RU kalitlarida takrorlanish yo'q");
  assert(uzKeys.length === ruKeys.length, "UZ va RU kalitlar soni 100% teng");
  assert(
    uzKeys.every((k) => Boolean(ruDictionary[k as keyof typeof ruDictionary]?.trim())),
    "Barcha UZ kalitlari uchun bo'sh bo'lmagan RU tarjima mavjud"
  );

  // 2. Parameterized translation & fallback
  assert(
    resolveTranslation("uz", "admin.itemsCount", { count: 7 }) === "7 ta",
    "UZ parametrli tarjima to'g'ri"
  );
  assert(
    resolveTranslation("ru", "admin.itemsCount", { count: 7 }) === "7 шт.",
    "RU parametrli tarjima to'g'ri"
  );
  assert(
    resolveTranslation("ru", "non_existent_key_43", "Xavfsiz matn") === "Xavfsiz matn",
    "Mavjud bo'lmagan kalitda texnik kalit ko'rsatilmaydi"
  );

  // 3. Locale-aware money & date formatting
  assert(money(150000, "uz").includes("so‘m"), "UZ valyuta formati to'g'ri");
  assert(money(150000, "ru").includes("сум"), "RU valyuta formati to'g'ri");
  assert(formatDate("2026-12-09T12:00:00Z", "ru") !== "-", "RU sana formati ishlaydi");
  assert(formatDateTime("2026-12-09T12:00:00Z", "uz") !== "-", "UZ sana/vaqt formati ishlaydi");

  // 4. localStorage key check
  assert(LOCALE_STORAGE_KEY === "kiyim_pos_locale", "localStorage kaliti saqlangan");

  // 5. All UI pages and modal components wired with useLanguage() + t()
  const wiredFiles = [
    "src/app/page.tsx",
    "src/app/admin/layout.tsx",
    "src/app/admin/page.tsx",
    "src/app/cashier/layout.tsx",
    "src/app/cashier/page.tsx",
    "src/app/receiver/layout.tsx",
    "src/app/receiver/page.tsx",
    "src/components/ParkCartModal.tsx",
    "src/components/ParkedCartsListModal.tsx",
    "src/components/ShortcutHelpModal.tsx",
    "src/components/BarcodePrintModal.tsx",
    "src/components/ShiftReportModal.tsx",
    "src/components/ThermalReceiptModal.tsx",
    "src/components/ReturnReceiptModal.tsx",
  ];
  for (const rel of wiredFiles) {
    const code = fs.readFileSync(path.join(process.cwd(), rel), "utf8");
    assert(code.includes("useLanguage") && code.includes("t("), `${rel} to'liq useLanguage() va t() bilan ulangan`);
  }

  // 6. Production JSON immutability
  assert(sha256(prodJson) === hJsonBefore, `data/pos_store.json SHA-256 o'zgarmadi: ${hJsonBefore}`);

  console.log("\nSTAGE 4.3 FULL UZ/RU LOCALIZATION BARCHA TESTLARI MUVAFFAQIYATLI O'TDI!");
}

main();
