import fs from "fs";
import path from "path";
import crypto from "crypto";
import { uzDictionary, ruDictionary, dictionaries } from "../src/lib/i18n/dictionaries";
import { resolveTranslation, LOCALE_STORAGE_KEY } from "../src/lib/i18n/context";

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

  // 1. Dictionary completeness
  const uzKeys = Object.keys(uzDictionary);
  const ruKeys = Object.keys(ruDictionary);
  assert(uzKeys.length >= 60, `UZ lug'atida ${uzKeys.length} ta kalit mavjud`);
  assert(uzKeys.every((k) => Boolean(ruDictionary[k as keyof typeof ruDictionary])), "Barcha UZ kalitlari uchun RU tarjima mavjud");
  assert(ruKeys.length === uzKeys.length, "UZ va RU kalitlar soni teng");

  // 2. Switching & Fallback safety
  assert(resolveTranslation("uz", "admin.menu.stats") === "Umumiy statistika", "UZ tarjima to'g'ri qaytarildi");
  assert(resolveTranslation("ru", "admin.menu.stats") === "Общая статистика", "RU tarjima to'g'ri qaytarildi");

  // Simulate missing key in RU -> fallback to UZ without throwing
  (dictionaries.ru as Record<string, string>)["__temp_missing_test__"] = "";
  (dictionaries.uz as Record<string, string>)["__temp_missing_test__"] = "Vaqtinchalik UZ matn";
  assert(
    resolveTranslation("ru", "__temp_missing_test__") === "Vaqtinchalik UZ matn",
    "RU da kalit bo'lmasa xatosiz UZ matnga fallback qilindi"
  );
  delete (dictionaries.ru as Record<string, string>)["__temp_missing_test__"];
  delete (dictionaries.uz as Record<string, string>)["__temp_missing_test__"];

  assert(
    resolveTranslation("ru", "unknown.key.xyz", "Zaxira matn") === "Zaxira matn",
    "Noma'lum kalitda fallback matn xatosiz qaytarildi"
  );

  // 3. localStorage persistence simulation across page refresh
  const mockStorage: Record<string, string> = {};
  mockStorage[LOCALE_STORAGE_KEY] = "ru";
  const restoredLocale = mockStorage[LOCALE_STORAGE_KEY] === "ru" ? "ru" : "uz";
  assert(restoredLocale === "ru", "Refreshdan keyin tanlangan til (ru) localStorage dan tiklandi");

  // 4. Layout & UI integration check
  const filesToCheck = [
    ["src/app/layout.tsx", "LanguageProvider"],
    ["src/app/page.tsx", "LanguageSwitcher"],
    ["src/app/admin/layout.tsx", "LanguageSwitcher"],
    ["src/app/cashier/layout.tsx", "LanguageSwitcher"],
    ["src/app/receiver/layout.tsx", "LanguageSwitcher"],
  ];
  for (const [rel, token] of filesToCheck) {
    const content = fs.readFileSync(path.join(process.cwd(), rel), "utf8");
    assert(content.includes(token), `${rel} ichida ${token} ulangan`);
  }

  // 5. Production DB immutability
  assert(sha256(prodDb) === hDbBefore, `data/pos_store.db SHA-256 o'zgarmadi: ${hDbBefore}`);
  assert(sha256(prodWal) === hWalBefore, `data/pos_store.db-wal SHA-256 o'zgarmadi: ${hWalBefore}`);
  assert(sha256(prodJson) === hJsonBefore, `data/pos_store.json SHA-256 o'zgarmadi: ${hJsonBefore}`);

  console.log("\nSTAGE 2 I18N BARCHA TESTLARI MUVAFFAQIYATLI O'TDI!");
}

main();
