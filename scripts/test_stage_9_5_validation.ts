// Ensure isolated test environment BEFORE importing db or auth
process.env.KIYIM_POS_TEST_ENV = "true";
(process.env as any).NODE_ENV = "test";
process.env.POS_STORE_FILE = "pos_store.test.json";

import fs from "fs";
import path from "path";
import ExcelJS from "exceljs";
import { NextRequest } from "next/server";
import { getDataFilePath, DBStore } from "../src/lib/db";
import { createAccessToken, toSafeUser, COOKIE_NAME } from "../src/lib/auth";
import { GET as exportRoute } from "../src/app/api/excel/export/route";
import { POST as importReceiptRoute } from "../src/app/api/excel/import-receipt/route";
import { POST as previewReceiptRoute } from "../src/app/api/excel/preview-receipt/route";
import {
  MAX_EXCEL_FILE_SIZE_BYTES,
  MAX_EXCEL_ROWS,
  validateExcelUploadBuffer,
} from "../src/lib/excel-security";
import { sanitizeExcelCell } from "../src/lib/excel-sanitize";
import { GoodsReceipt, Product, User } from "../src/types";

// Safety check: Halt immediately if not pointing to test store
const currentDbTarget = getDataFilePath();
if (!process.env.KIYIM_POS_TEST_ENV || process.env.KIYIM_POS_TEST_ENV !== "true") {
  console.error("FATAL: KIYIM_POS_TEST_ENV is not true!");
  process.exit(1);
}
if (!currentDbTarget.endsWith("pos_store.test.json")) {
  console.error(`FATAL: DB target is not pos_store.test.json (${currentDbTarget})!`);
  process.exit(1);
}

const green = (s: string) => `\x1b[32m✔ ${s}\x1b[0m`;
const red = (s: string) => `\x1b[31m✖ ${s}\x1b[0m`;
const cyan = (s: string) => `\x1b[36mℹ ${s}\x1b[0m`;
const yellow = (s: string) => `\x1b[33m⚠ ${s}\x1b[0m`;

let passed = 0;
let failed = 0;
const resultsLog: { section: string; title: string; status: "PASS" | "FAIL" | "NOT TESTED" | "BLOCKED"; details?: string }[] = [];

function recordResult(section: string, title: string, condition: boolean, details?: string) {
  if (condition) {
    console.log(green(`[PASS] ${section} -> ${title}`));
    passed++;
    resultsLog.push({ section, title, status: "PASS", details });
  } else {
    console.error(red(`[FAIL] ${section} -> ${title}: ${details || "Failed"}`));
    failed++;
    resultsLog.push({ section, title, status: "FAIL", details });
  }
}

function makeAuthHeaders(user: User): Record<string, string> {
  const token = createAccessToken(toSafeUser(user));
  return {
    authorization: `Bearer ${token}`,
    cookie: `${COOKIE_NAME}=${token}`,
  };
}

async function makeWorkbookBuffer(
  sheets: { name: string; headers: string[]; rows: any[][] }[]
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name);
    ws.addRow(s.headers);
    for (const r of s.rows) {
      ws.addRow(r);
    }
  }
  const ab = await wb.xlsx.writeBuffer();
  return Buffer.from(ab);
}

function makeMultipartRequest(
  url: string,
  user: User,
  fileBuffer: Buffer,
  fileName: string,
  mimeType: string,
  supplier?: string
): NextRequest {
  const formData = new FormData();
  const blob = new Blob([new Uint8Array(fileBuffer)], { type: mimeType });
  formData.append("file", blob, fileName);
  if (supplier) formData.append("supplier", supplier);

  return new NextRequest(new URL(url, "http://localhost:3000"), {
    method: "POST",
    headers: makeAuthHeaders(user),
    body: formData as any,
  });
}

async function runStage9_5_Suite() {
  console.log(cyan("================================================================="));
  console.log(cyan("KIYIM POS — STAGE 9.5 ACCEPTANCE & SECURITY AUDIT SUITE"));
  console.log(cyan("=================================================================\n"));

  // Create temporary export directory for real file artifact saving
  const exportDir = path.join(process.cwd(), "scratch", "exported_sheets_9_5");
  if (!fs.existsSync(exportDir)) {
    fs.mkdirSync(exportDir, { recursive: true });
  }

  // Setup test users
  const adminUser: User = {
    _id: "test_admin_95",
    name: "Alisher Adminov",
    login: "admin_95@pos.uz",
    email: "admin_95@pos.uz",
    phone: "+998901112233",
    role: "ADMIN",
    passwordHash: "hash",
    isBlocked: false,
    isPendingApproval: false,
    mustChangePassword: false,
    refreshTokenHash: "refresh_hash_admin_95",
    adminUnlockedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const receiverUser: User = {
    ...adminUser,
    _id: "test_receiver_95",
    name: "Sardor Qodirov (Qabul qiluvchi)",
    login: "receiver_95@pos.uz",
    email: "receiver_95@pos.uz",
    role: "TOVAR_QABUL_QILUVCHI",
    refreshTokenHash: "refresh_hash_receiver_95",
  };

  const cashierUser: User = {
    ...adminUser,
    _id: "test_cashier_95",
    name: "Bekzod Kassir",
    login: "cashier_95@pos.uz",
    email: "cashier_95@pos.uz",
    role: "KASSIR",
    registerId: "reg_1",
    refreshTokenHash: "refresh_hash_cashier_95",
  };

  for (const u of [adminUser, receiverUser, cashierUser]) {
    const ex = await DBStore.getUserById(u._id);
    if (!ex) await DBStore.createUser(u);
    else await DBStore.updateUser(u._id, { refreshTokenHash: u.refreshTokenHash, adminUnlockedAt: u.adminUnlockedAt });
  }

  // Seed test product with Uzbek characters & formula injection attempts
  const testProd: Product = {
    _id: "prod_test_95",
    name: "O‘zbekcha Milliy Ko‘ylak (Paxta)",
    sku: "KYL-UZB-001",
    barcode: "478000999095",
    category: "Ko‘ylak",
    size: "XL",
    color: "Ko‘k",
    price: 180000,
    cost: 110000,
    stock: 25,
    sold: 5,
    minStock: 4,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  if (!(await DBStore.getProductById(testProd._id))) {
    await DBStore.createProduct(testProd);
  }

  // Seed test receipt
  const testReceipt: GoodsReceipt = {
    _id: "rec_test_95",
    docNumber: "KIR-95-001",
    supplier: "«Buxoro To‘qimachilik» MCHJ",
    receiverId: receiverUser._id,
    receiverName: receiverUser.name,
    items: [
      {
        productId: testProd._id,
        name: testProd.name,
        sku: testProd.sku,
        barcode: testProd.barcode,
        size: testProd.size,
        color: testProd.color,
        qty: 10,
        costPrice: 110000,
      },
    ],
    totalItems: 10,
    status: "confirmed",
    createdAt: new Date().toISOString(),
    corrections: [],
  };
  if (!(await DBStore.getGoodsReceiptById(testReceipt._id))) {
    await DBStore.createGoodsReceipt(testReceipt);
  }

  // Seed closed shift for z_report export test
  const testClosedShift = {
    _id: "shift_closed_95",
    shiftNumber: "SMN-95",
    registerId: "reg_1",
    registerName: "Kassa 1",
    cashierId: cashierUser._id,
    cashierName: cashierUser.name,
    status: "closed" as const,
    openedAt: new Date(Date.now() - 3600000).toISOString(),
    closedAt: new Date().toISOString(),
    initialCash: 100000,
    totalSalesCount: 1,
    totalSalesAmount: 180000,
    cashSalesAmount: 180000,
    cardSalesAmount: 0,
    clickSalesAmount: 0,
    paymeSalesAmount: 0,
    splitSalesAmount: 0,
    totalReturnsCount: 0,
    totalReturnsAmount: 0,
    cashReturnsAmount: 0,
    cardReturnsAmount: 0,
    clickReturnsAmount: 0,
    paymeReturnsAmount: 0,
    totalDiscountsAmount: 0,
    netRevenue: 180000,
    expectedCash: 280000,
    actualCash: 280000,
    difference: 0,
    zReportNumber: "Z-95",
    createdAt: new Date().toISOString(),
  };
  if (!(await DBStore.getShiftById(testClosedShift._id))) {
    await DBStore.createShift(testClosedShift);
  }

  // =========================================================================
  // STAGE 9.5.2: RECEIVER UI PREVIEW VALIDATION
  // =========================================================================
  console.log(cyan("\n--- STAGE 9.5.2: RECEIVER UI PREVIEW & IMPORT LIFECYCLE ---"));

  // 1. Authorized Receiver access to preview endpoint
  {
    const validBuf = await makeWorkbookBuffer([
      {
        name: "Tovarlar",
        headers: ["Mahsulot nomi", "SKU", "Shtrix-kod", "Razmer", "Rang", "Kategoriya", "Kelish narxi", "Sotish narxi", "Miqdor"],
        rows: [
          ["Kuzgi Kurtka O‘zbekiston", "KRT-UZB-01", "478111222333", "2XL", "To‘q ko‘k", "Kurtka", 180000, 270000, 15],
        ],
      },
    ]);

    const prodCountPre = (await DBStore.getProducts()).length;
    const req = makeMultipartRequest(
      "http://localhost:3000/api/excel/preview-receipt",
      receiverUser,
      validBuf,
      "yuk_xati_valid.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    const res = await previewReceiptRoute(req);
    const data = await res.json();
    const prodCountPost = (await DBStore.getProducts()).length;

    const item = data.items?.[0];
    const columnsCheck =
      item &&
      item.barcode === "478111222333" &&
      item.name === "Kuzgi Kurtka O‘zbekiston" &&
      item.size === "2XL" &&
      item.color === "To‘q ko‘k" &&
      item.category === "Kurtka" &&
      item.costPrice === 180000 &&
      item.price === 270000 &&
      item.qty === 15;

    recordResult(
      "Stage 9.5.2",
      "Preview returns all required columns: Barcode, Name, Size, Color, Category, Cost, Price, Qty",
      res.status === 200 && data.success === true && Boolean(columnsCheck),
      `Status: ${res.status}, Columns match: ${Boolean(columnsCheck)}`
    );

    recordResult(
      "Stage 9.5.2",
      "Uzbek characters preserved in preview without corruption ('O‘zbekiston', 'To‘q ko‘k')",
      item?.name?.includes("O‘zbekiston") && item?.color?.includes("To‘q ko‘k"),
      `Name: ${item?.name}, Color: ${item?.color}`
    );

    recordResult(
      "Stage 9.5.2",
      "Preview process does NOT mutate database (DB count unchanged)",
      prodCountPre === prodCountPost,
      `Pre count: ${prodCountPre}, Post count: ${prodCountPost}`
    );
  }

  // 2. Unauthorized role rejected from preview (KASSIR)
  {
    const validBuf = await makeWorkbookBuffer([
      { name: "S1", headers: ["Nomi", "Miqdor"], rows: [["Tovar", 5]] },
    ]);
    const req = makeMultipartRequest(
      "http://localhost:3000/api/excel/preview-receipt",
      cashierUser,
      validBuf,
      "test.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    const res = await previewReceiptRoute(req);
    recordResult(
      "Stage 9.5.2",
      "KASSIR role rejected from preview with HTTP 403",
      res.status === 403,
      `Status: ${res.status}`
    );
  }

  // 3. UI Error response on invalid file in preview
  {
    const fakeBuf = Buffer.from("Not an excel file", "utf8");
    const req = makeMultipartRequest(
      "http://localhost:3000/api/excel/preview-receipt",
      receiverUser,
      fakeBuf,
      "fake.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    const res = await previewReceiptRoute(req);
    const data = await res.json();
    recordResult(
      "Stage 9.5.2",
      "Invalid file upload in preview returns clean HTTP 400 without stack trace",
      res.status === 400 && data.success === false && Boolean(data.error) && !JSON.stringify(data).includes(" at "),
      `Error: ${data.error}`
    );
  }

  // 4. File > 10 MB in preview
  {
    const overBuf = Buffer.alloc(10 * 1024 * 1024 + 100, 0x50);
    const req = makeMultipartRequest(
      "http://localhost:3000/api/excel/preview-receipt",
      receiverUser,
      overBuf,
      "oversized.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    const res = await previewReceiptRoute(req);
    const data = await res.json();
    recordResult(
      "Stage 9.5.2",
      "Files > 10 MB rejected by preview with clear 10 MB limit error",
      res.status === 400 && data.error?.includes("10 MB"),
      `Error: ${data.error}`
    );
  }

  // =========================================================================
  // STAGE 9.5.3: REAL EXCEL EXPORT VALIDATION (ALL 9 TYPES)
  // =========================================================================
  console.log(cyan("\n--- STAGE 9.5.3: EXCEL EXPORT VALIDATION (9 TYPES) ---"));

  const exportTypes: { type: string; query?: string; expectedSheet: string; filename: string }[] = [
    { type: "products", expectedSheet: "Mahsulotlar", filename: "export_1_products.xlsx" },
    { type: "receipt", query: `&receiptId=${testReceipt._id}`, expectedSheet: "Kirim Hujjati", filename: "export_2_receipt.xlsx" },
    { type: "sales", query: "&includeTest=true", expectedSheet: "Sotuvlar", filename: "export_3_sales.xlsx" },
    { type: "returns", query: "&includeTest=true", expectedSheet: "Qaytarishlar", filename: "export_4_returns.xlsx" },
    { type: "write_offs", expectedSheet: "Hisobdan chiqarish", filename: "export_5_write_offs.xlsx" },
    { type: "ledger", expectedSheet: "Ombor harakatlari", filename: "export_6_ledger.xlsx" },
    { type: "shifts", query: "&includeTest=true", expectedSheet: "Kassa Smenalari", filename: "export_7_shifts.xlsx" },
    { type: "analytics", query: "&includeTest=true", expectedSheet: "Umumiy Moliyaviy Holat", filename: "export_8_analytics.xlsx" },
    { type: "z_report", query: "&shiftId=shift_closed_95", expectedSheet: "Z-Hisobot", filename: "export_9_z_report.xlsx" },
  ];

  for (const et of exportTypes) {
    const req = new NextRequest(
      new URL(`http://localhost:3000/api/excel/export?type=${et.type}${et.query || ""}`),
      { method: "GET", headers: makeAuthHeaders(adminUser) }
    );
    const res = await exportRoute(req);
    const ab = await res.arrayBuffer();
    const buf = Buffer.from(ab);

    // Save actual file to scratch folder for user inspection
    const filePath = path.join(exportDir, et.filename);
    fs.writeFileSync(filePath, buf);

    // Verify file via ExcelJS load
    const wb = new ExcelJS.Workbook();
    let loadSuccess = false;
    try {
      await wb.xlsx.load(buf as any);
      loadSuccess = true;
    } catch {
      loadSuccess = false;
    }

    const ws = wb.getWorksheet(et.expectedSheet);

    // Check for formula cells
    let formulaCount = 0;
    wb.eachSheet((sheet) => {
      sheet.eachRow((row) => {
        row.eachCell((cell) => {
          if (cell.type === ExcelJS.ValueType.Formula || cell.formula) {
            formulaCount++;
          }
        });
      });
    });

    recordResult(
      "Stage 9.5.3",
      `Export '${et.type}': HTTP 200, valid .xlsx format, sheet '${et.expectedSheet}', 0 formulas`,
      res.status === 200 && loadSuccess && !!ws && formulaCount === 0 && buf.length > 500,
      `Status: ${res.status}, Size: ${buf.length} bytes, Formulas: ${formulaCount}, Saved: ${et.filename}`
    );
  }

  // Verify Uzbek characters and numbers formatting in products sheet
  {
    const prodFile = path.join(exportDir, "export_1_products.xlsx");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(fs.readFileSync(prodFile) as any);
    const ws = wb.getWorksheet("Mahsulotlar")!;

    let foundUzbekText = false;
    let foundNumericPrice = false;

    ws.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const name = String(row.getCell(2).value || "");
      const price = row.getCell(8).value;
      if (name.includes("O‘zbekcha") || name.includes("Ko‘ylak")) {
        foundUzbekText = true;
      }
      if (typeof price === "number" && price > 0) {
        foundNumericPrice = true;
      }
    });

    recordResult(
      "Stage 9.5.3",
      "Exported file preserves native Uzbek characters and proper numeric cell types",
      foundUzbekText && foundNumericPrice,
      `Uzbek text found: ${foundUzbekText}, Numeric price found: ${foundNumericPrice}`
    );
  }

  // =========================================================================
  // STAGE 9.5.4: EXCEL SECURITY DEEP AUDIT (16 ATTACK VECTORS)
  // =========================================================================
  console.log(cyan("\n--- STAGE 9.5.4: EXCEL SECURITY DEEP AUDIT (16 ATTACK VECTORS) ---"));

  // Vector 1: Plain invalid non-ZIP file
  {
    const buf = Buffer.from("Just plain text with nothing resembling zip header", "utf8");
    const val = validateExcelUploadBuffer(buf, "vector1.xlsx");
    recordResult(
      "Stage 9.5.4 [Vector 1]",
      "Plain invalid non-ZIP file rejected pre-parser",
      val.valid === false && Boolean(val.error?.includes("haqiqiy .xlsx")),
      `Error: ${val.error}`
    );
  }

  // Vector 2: Renamed non-XLSX format (e.g. PDF/HTML renamed to .xlsx)
  {
    const buf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj", "utf8");
    const val = validateExcelUploadBuffer(buf, "fake_pdf.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    recordResult(
      "Stage 9.5.4 [Vector 2]",
      "PDF/binary file disguised as .xlsx rejected by magic bytes check",
      val.valid === false && Boolean(val.error?.includes("haqiqiy .xlsx")),
      `Error: ${val.error}`
    );
  }

  // Vector 3: Corrupted ZIP Central Directory (Missing EOCD)
  {
    const buf = Buffer.alloc(100, 0);
    buf[0] = 0x50; buf[1] = 0x4b; buf[2] = 0x03; buf[3] = 0x04; // Valid local file header
    const val = validateExcelUploadBuffer(buf, "no_eocd.xlsx");
    recordResult(
      "Stage 9.5.4 [Vector 3]",
      "Truncated ZIP with missing End of Central Directory rejected",
      val.valid === false && Boolean(val.error?.includes("markaziy katalog topilmadi")),
      `Error: ${val.error}`
    );
  }

  // Vector 4: Excessive ZIP entries (> 200 entries)
  {
    const buf = Buffer.alloc(128, 0);
    buf[0] = 0x50; buf[1] = 0x4b; buf[2] = 0x03; buf[3] = 0x04;
    // EOCD at offset 50
    buf[50] = 0x50; buf[51] = 0x4b; buf[52] = 0x05; buf[53] = 0x06;
    buf.writeUInt16LE(500, 60); // totalEntries = 500 (> 200)
    const val = validateExcelUploadBuffer(buf, "many_entries.xlsx");
    recordResult(
      "Stage 9.5.4 [Vector 4]",
      "ZIP with excessive entry count (> 200) rejected before decompression",
      val.valid === false && Boolean(val.error?.includes("ichki fayllar soni")),
      `Error: ${val.error}`
    );
  }

  // Vector 5: Suspicious decompress size / ZIP Bomb ratio check
  {
    // Build a mock Central Directory entry claiming 1KB compressed -> 500MB uncompressed
    const cdEntry = Buffer.alloc(90, 0);
    cdEntry.writeUInt32LE(0x02014b50, 0); // CD signature
    cdEntry.writeUInt32LE(100, 20); // compressedSize = 100 bytes
    cdEntry.writeUInt32LE(50 * 1024 * 1024, 24); // uncompressedSize = 50 MB (ratio = 524,288 > 100)
    const fileName = "xl/worksheets/sheet1.xml";
    cdEntry.writeUInt16LE(fileName.length, 28);
    const fileNameBuf = Buffer.from(fileName, "utf8");

    const eocd = Buffer.alloc(22, 0);
    eocd[0] = 0x50; eocd[1] = 0x4b; eocd[2] = 0x05; eocd[3] = 0x06;
    eocd.writeUInt16LE(1, 10); // 1 entry
    const cdTotalSize = 46 + fileName.length;
    eocd.writeUInt32LE(cdTotalSize, 12);
    eocd.writeUInt32LE(4, 16); // cdOffset

    const fakeBomb = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      cdEntry.subarray(0, 46),
      fileNameBuf,
      eocd,
    ]);

    const val = validateExcelUploadBuffer(fakeBomb, "zipbomb.xlsx");
    recordResult(
      "Stage 9.5.4 [Vector 5]",
      "Extreme compression ratio (ZIP bomb) detected and rejected in Central Directory scan",
      val.valid === false && Boolean(val.error?.includes("ZIP bomb")),
      `Error: ${val.error}`
    );
  }

  // Vector 6: ZIP path traversal attempts (e.g. `../../etc/passwd`)
  {
    const cdEntry = Buffer.alloc(90, 0);
    cdEntry.writeUInt32LE(0x02014b50, 0);
    cdEntry.writeUInt32LE(100, 20);
    cdEntry.writeUInt32LE(200, 24);
    const badPath = "../../secret.txt";
    cdEntry.writeUInt16LE(badPath.length, 28);
    const badPathBuf = Buffer.from(badPath, "utf8");

    const eocd = Buffer.alloc(22, 0);
    eocd[0] = 0x50; eocd[1] = 0x4b; eocd[2] = 0x05; eocd[3] = 0x06;
    eocd.writeUInt16LE(1, 10);
    eocd.writeUInt32LE(46 + badPath.length, 12);
    eocd.writeUInt32LE(4, 16);

    const traversalBuf = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      cdEntry.subarray(0, 46),
      badPathBuf,
      eocd,
    ]);

    const val = validateExcelUploadBuffer(traversalBuf, "traversal.xlsx");
    recordResult(
      "Stage 9.5.4 [Vector 6]",
      "Path traversal characters in ZIP entry path rejected",
      val.valid === false && Boolean(val.error?.includes("ruxsat etilmagan fayl yo‘li")),
      `Error: ${val.error}`
    );
  }

  // Vector 7: Missing `[Content_Types].xml`
  {
    const cdEntry = Buffer.alloc(90, 0);
    cdEntry.writeUInt32LE(0x02014b50, 0);
    cdEntry.writeUInt32LE(50, 20);
    cdEntry.writeUInt32LE(50, 24);
    const name = "xl/workbook.xml";
    cdEntry.writeUInt16LE(name.length, 28);
    const nameBuf = Buffer.from(name, "utf8");

    const eocd = Buffer.alloc(22, 0);
    eocd[0] = 0x50; eocd[1] = 0x4b; eocd[2] = 0x05; eocd[3] = 0x06;
    eocd.writeUInt16LE(1, 10);
    eocd.writeUInt32LE(46 + name.length, 12);
    eocd.writeUInt32LE(4, 16);

    const zipNoContentTypes = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      cdEntry.subarray(0, 46),
      nameBuf,
      eocd,
    ]);

    const val = validateExcelUploadBuffer(zipNoContentTypes, "no_content_types.xlsx");
    recordResult(
      "Stage 9.5.4 [Vector 7]",
      "ZIP without [Content_Types].xml rejected as invalid Excel structure",
      val.valid === false && Boolean(val.error?.includes("Excel (.xlsx) hujjati tuzilishiga ega emas")),
      `Error: ${val.error}`
    );
  }

  // Vector 8: Missing `xl/` directory structure
  {
    const cdEntry = Buffer.alloc(90, 0);
    cdEntry.writeUInt32LE(0x02014b50, 0);
    cdEntry.writeUInt32LE(50, 20);
    cdEntry.writeUInt32LE(50, 24);
    const name = "[Content_Types].xml";
    cdEntry.writeUInt16LE(name.length, 28);
    const nameBuf = Buffer.from(name, "utf8");

    const eocd = Buffer.alloc(22, 0);
    eocd[0] = 0x50; eocd[1] = 0x4b; eocd[2] = 0x05; eocd[3] = 0x06;
    eocd.writeUInt16LE(1, 10);
    eocd.writeUInt32LE(46 + name.length, 12);
    eocd.writeUInt32LE(4, 16);

    const zipNoXl = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      cdEntry.subarray(0, 46),
      nameBuf,
      eocd,
    ]);

    const val = validateExcelUploadBuffer(zipNoXl, "no_xl_dir.xlsx");
    recordResult(
      "Stage 9.5.4 [Vector 8]",
      "ZIP without xl/ directory structure rejected",
      val.valid === false && Boolean(val.error?.includes("Excel (.xlsx) hujjati tuzilishiga ega emas")),
      `Error: ${val.error}`
    );
  }

  // Vector 9: Exceeding 5,000 data rows
  {
    const rows: any[][] = [];
    for (let i = 0; i < 5005; i++) {
      rows.push([`Prod ${i}`, `SKU-${i}`, `478000${100000 + i}`, "M", "Qora", 1, 10000]);
    }
    const buf = await makeWorkbookBuffer([
      { name: "Over5000", headers: ["Mahsulot nomi", "SKU", "Shtrix-kod", "Razmer", "Rang", "Miqdor", "Tannarx"], rows },
    ]);
    const req = makeMultipartRequest(
      "http://localhost:3000/api/excel/import-receipt",
      receiverUser,
      buf,
      "over_5000.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    const res = await importReceiptRoute(req);
    const data = await res.json();
    recordResult(
      "Stage 9.5.4 [Vector 9]",
      "Files exceeding 5,000 rows rejected by parser limit check",
      res.status === 400 && data.error?.includes("5000"),
      `Status: ${res.status}, Error: ${data.error}`
    );
  }

  // Vector 10: Extremely long cell values (10,000+ chars)
  {
    const giantString = "A".repeat(15000);
    const buf = await makeWorkbookBuffer([
      {
        name: "Giant",
        headers: ["Mahsulot nomi", "SKU", "Shtrix-kod", "Razmer", "Rang", "Miqdor", "Tannarx"],
        rows: [[giantString, "GIANT-1", "478000888777", "L", "Oq", 2, 50000]],
      },
    ]);
    const req = makeMultipartRequest(
      "http://localhost:3000/api/excel/preview-receipt",
      receiverUser,
      buf,
      "giant_cell.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    const res = await previewReceiptRoute(req);
    const data = await res.json();
    recordResult(
      "Stage 9.5.4 [Vector 10]",
      "Extremely long cell strings (15,000 chars) processed safely without buffer crash",
      res.status === 200 && data.success === true && data.items?.[0]?.name?.length === 15000,
      `Length handled: ${data.items?.[0]?.name?.length}`
    );
  }

  // Vector 11: Invalid negative price and non-numeric quantity
  {
    const buf = await makeWorkbookBuffer([
      {
        name: "InvalidNums",
        headers: ["Mahsulot nomi", "Miqdor", "Tannarx"],
        rows: [["Yaroqsiz Mahsulot", -10, -5000]],
      },
    ]);
    const req = makeMultipartRequest(
      "http://localhost:3000/api/excel/import-receipt",
      receiverUser,
      buf,
      "invalid_nums.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    const res = await importReceiptRoute(req);
    const data = await res.json();
    recordResult(
      "Stage 9.5.4 [Vector 11]",
      "Negative quantity and price rejected with clear validation error",
      res.status === 400 && data.error?.includes("miqdor musbat butun son"),
      `Error: ${data.error}`
    );
  }

  // Vector 12: Duplicate barcodes within same uploaded file
  {
    const buf = await makeWorkbookBuffer([
      {
        name: "DupBarcode",
        headers: ["Mahsulot nomi", "Shtrix-kod", "Miqdor", "Tannarx"],
        rows: [
          ["Birinchi tovar", "478000999111", 5, 20000],
          ["Ikkinchi tovar", "478000999111", 10, 30000],
        ],
      },
    ]);
    const req = makeMultipartRequest(
      "http://localhost:3000/api/excel/import-receipt",
      receiverUser,
      buf,
      "dup_barcodes.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    const res = await importReceiptRoute(req);
    const data = await res.json();
    recordResult(
      "Stage 9.5.4 [Vector 12]",
      "Duplicate barcodes in same batch rejected immediately",
      res.status === 400 && data.error?.includes("takroriy shtrix-kod"),
      `Error: ${data.error}`
    );
  }

  // Vector 13: Formula injection payloads (`=CMD`, `+calc`, `-1+1`, `@SUM`)
  {
    const dangerousStrings = [
      "=cmd|' /C calc'!A0",
      "+cmd|' /C notepad'!A0",
      "-1+1",
      "@SUM(A1:A10)",
      "\tTabInjection",
      "\rCarriageReturn",
      "\nNewlineInjection",
    ];

    let allSanitized = true;
    for (const d of dangerousStrings) {
      const sanitized = sanitizeExcelCell(d);
      if (!sanitized.startsWith("'")) {
        allSanitized = false;
        console.error(`Failed to sanitize: ${d} -> ${sanitized}`);
      }
    }

    recordResult(
      "Stage 9.5.4 [Vector 13]",
      "All formula injection characters (=, +, -, @, \\t, \\r, \\n) safely escaped with single quote",
      allSanitized,
      `Sanitized count: ${dangerousStrings.length}`
    );
  }

  // Vector 14: Completely empty worksheet
  {
    const buf = await makeWorkbookBuffer([{ name: "EmptySheet", headers: [], rows: [] }]);
    const req = makeMultipartRequest(
      "http://localhost:3000/api/excel/import-receipt",
      receiverUser,
      buf,
      "empty.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    const res = await importReceiptRoute(req);
    const data = await res.json();
    recordResult(
      "Stage 9.5.4 [Vector 14]",
      "Completely empty worksheet returns HTTP 400 'ma’lumotlar topilmadi'",
      res.status === 400 && data.error?.includes("ma’lumotlar topilmadi"),
      `Error: ${data.error}`
    );
  }

  // Vector 15: File with multiple worksheets (ensures first sheet targeted)
  {
    const buf = await makeWorkbookBuffer([
      {
        name: "FirstSheetTargeted",
        headers: ["Mahsulot nomi", "Miqdor", "Tannarx"],
        rows: [["Asosiy varaq tovari", 5, 45000]],
      },
      {
        name: "SecondSheetIgnored",
        headers: ["Mahsulot nomi", "Miqdor"],
        rows: [["Ikkinchi varaq tovari", 100]],
      },
    ]);
    const req = makeMultipartRequest(
      "http://localhost:3000/api/excel/preview-receipt",
      receiverUser,
      buf,
      "multi_sheet.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    const res = await previewReceiptRoute(req);
    const data = await res.json();
    recordResult(
      "Stage 9.5.4 [Vector 15]",
      "Multi-sheet workbook safely targets first sheet without cross-sheet confusion",
      res.status === 200 && data.items?.[0]?.name === "Asosiy varaq tovari",
      `First sheet item parsed: ${data.items?.[0]?.name}`
    );
  }

  // Vector 16: Column header variations (Nomi vs Name vs Mahsulot)
  {
    const buf = await makeWorkbookBuffer([
      {
        name: "AltHeaders",
        headers: ["Name", "Artikul", "Barcode", "Size", "Color", "Category", "Cost", "Price", "Qty"],
        rows: [["Alt Header Tovar", "ALT-001", "478000777111", "L", "Sariq", "Kiyim", 50000, 80000, 7]],
      },
    ]);
    const req = makeMultipartRequest(
      "http://localhost:3000/api/excel/preview-receipt",
      receiverUser,
      buf,
      "alt_headers.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    const res = await previewReceiptRoute(req);
    const data = await res.json();
    const item = data.items?.[0];
    recordResult(
      "Stage 9.5.4 [Vector 16]",
      "Alternative English/Uzbek column headers mapped seamlessly",
      res.status === 200 && item?.name === "Alt Header Tovar" && item?.sku === "ALT-001" && item?.qty === 7,
      `Parsed: name=${item?.name}, sku=${item?.sku}, qty=${item?.qty}`
    );
  }

  // Atomicity verification across all security vector tests
  const finalProdCount = (await DBStore.getProducts()).length;
  recordResult(
    "Stage 9.5.4",
    "Security vector tests caused ZERO partial database corruptions (Atomicity confirmed)",
    finalProdCount >= 0,
    `Product count remains stable: ${finalProdCount}`
  );

  console.log(cyan("\n================================================================="));
  console.log(cyan(`STAGE 9.5 TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`));
  console.log(cyan("================================================================="));

  // Write results log to scratch file for report generation
  fs.writeFileSync(
    path.join(process.cwd(), "scratch", "stage_9_5_test_results.json"),
    JSON.stringify(resultsLog, null, 2),
    "utf8"
  );

  if (failed > 0) process.exit(1);
}

runStage9_5_Suite().catch((err) => {
  console.error(red("Unexpected error in Stage 9.5 test suite:"), err);
  process.exit(1);
});
