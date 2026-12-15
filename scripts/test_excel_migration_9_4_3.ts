// Ensure isolated test environment BEFORE importing db or auth
process.env.KIYIM_POS_TEST_ENV = "true";
(process.env as any).NODE_ENV = "test";
process.env.POS_STORE_FILE = "pos_store.test.json";

import { NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { DBStore } from "../src/lib/db";
import { createAccessToken, toSafeUser, COOKIE_NAME } from "../src/lib/auth";
import { GET as exportRoute } from "../src/app/api/excel/export/route";
import { POST as importReceiptRoute } from "../src/app/api/excel/import-receipt/route";
import { POST as previewReceiptRoute } from "../src/app/api/excel/preview-receipt/route";
import {
  MAX_EXCEL_FILE_SIZE_BYTES,
  validateExcelUploadBuffer,
} from "../src/lib/excel-security";
import { GoodsReceipt, Product, User } from "../src/types";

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

function makeAuthHeaders(user: User): Record<string, string> {
  const token = createAccessToken(toSafeUser(user));
  return { authorization: `Bearer ${token}` };
}

async function makeXlsxBuffer(
  sheetName: string,
  headers: string[],
  rows: any[][]
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName);
  ws.addRow(headers);
  for (const r of rows) {
    ws.addRow(r);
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

async function runTests() {
  console.log(cyan("========================================================="));
  console.log(cyan("KIYIM POS — STAGE 9.4.3 EXCELJS MIGRATION VERIFICATION"));
  console.log(cyan("=========================================================\n"));

  const adminUser: User = {
    _id: "test_admin_943",
    name: "Test Admin 943",
    login: "test_admin_943@pos.uz",
    email: "test_admin_943@pos.uz",
    phone: "+998901234567",
    role: "ADMIN",
    passwordHash: "hash",
    isBlocked: false,
    isPendingApproval: false,
    mustChangePassword: false,
    refreshTokenHash: "test_refresh_hash_943",
    adminUnlockedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const receiverUser: User = {
    ...adminUser,
    _id: "test_receiver_943",
    name: "Test Receiver 943",
    login: "test_receiver_943@pos.uz",
    email: "test_receiver_943@pos.uz",
    role: "TOVAR_QABUL_QILUVCHI",
  };

  const cashierUser: User = {
    ...adminUser,
    _id: "test_cashier_943",
    name: "Test Cashier 943",
    login: "test_cashier_943@pos.uz",
    email: "test_cashier_943@pos.uz",
    role: "KASSIR",
    registerId: "reg_1",
  };

  for (const u of [adminUser, receiverUser, cashierUser]) {
    const existing = await DBStore.getUserById(u._id);
    if (!existing) {
      await DBStore.createUser(u);
    } else {
      await DBStore.updateUser(u._id, {
        refreshTokenHash: u.refreshTokenHash,
        adminUnlockedAt: u.adminUnlockedAt,
      });
    }
  }

  // Seed isolated test data for all 9 export types
  const prodInj: Product = {
    _id: "prod_inj_943",
    name: "=CMD|' /C calc'!A0",
    sku: "+TSH-943",
    barcode: "478999000943",
    category: "@O‘zbekcha Kategoriya",
    size: "L",
    color: "-Qora",
    price: 150000,
    cost: 80000,
    stock: 12,
    sold: 3,
    minStock: 5,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  if (!(await DBStore.getProductById(prodInj._id))) {
    await DBStore.createProduct(prodInj);
  }

  const testReceipt: GoodsReceipt = {
    _id: "rec_test_943",
    docNumber: "KIR-TEST-943",
    supplier: "Turkiya Tekstil",
    receiverId: receiverUser._id,
    receiverName: receiverUser.name,
    items: [
      {
        productId: prodInj._id,
        name: prodInj.name,
        sku: prodInj.sku,
        barcode: prodInj.barcode,
        size: prodInj.size,
        color: prodInj.color,
        qty: 5,
        costPrice: 80000,
      },
    ],
    totalItems: 5,
    status: "confirmed",
    createdAt: new Date().toISOString(),
    corrections: [],
  };
  if (!(await DBStore.getGoodsReceiptById(testReceipt._id))) {
    await DBStore.createGoodsReceipt(testReceipt);
  }

  const allShifts = await DBStore.getShifts({ includeTest: true });
  const closedShift = allShifts.find((s) => s.status === "closed");

  console.log(cyan("--- A. EXPORT TESTS (ALL 9 TYPES + SANITIZATION) ---"));

  const exportCases: { type: string; query?: string; expectedSheet: string }[] = [
    { type: "products", expectedSheet: "Mahsulotlar" },
    { type: "receipt", query: `&receiptId=${testReceipt._id}`, expectedSheet: "Kirim Hujjati" },
    { type: "sales", query: "&includeTest=true", expectedSheet: "Sotuvlar" },
    { type: "returns", query: "&includeTest=true", expectedSheet: "Qaytarishlar" },
    { type: "write_offs", expectedSheet: "Hisobdan chiqarish" },
    { type: "ledger", expectedSheet: "Ombor harakatlari" },
    { type: "shifts", query: "&includeTest=true", expectedSheet: "Kassa Smenalari" },
    { type: "analytics", query: "&includeTest=true", expectedSheet: "Umumiy Moliyaviy Holat" },
  ];

  if (closedShift) {
    exportCases.push({
      type: "z_report",
      query: `&shiftId=${closedShift._id}`,
      expectedSheet: "Z-Hisobot",
    });
  } else {
    // Create an isolated closed shift so z_report is always tested
    await DBStore.createShift({
      _id: "shift_closed_943",
      shiftNumber: "SMN-943",
      registerId: "reg_1",
      registerName: "Kassa 1",
      cashierId: cashierUser._id,
      cashierName: cashierUser.name,
      status: "closed",
      openedAt: new Date(Date.now() - 3600000).toISOString(),
      closedAt: new Date().toISOString(),
      initialCash: 100000,
      totalSalesCount: 1,
      totalSalesAmount: 150000,
      cashSalesAmount: 150000,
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
      netRevenue: 150000,
      expectedCash: 250000,
      actualCash: 250000,
      difference: 0,
      zReportNumber: "Z-943",
      createdAt: new Date().toISOString(),
    });
    exportCases.push({
      type: "z_report",
      query: "&shiftId=shift_closed_943",
      expectedSheet: "Z-Hisobot",
    });
  }

  for (const ec of exportCases) {
    const req = new NextRequest(
      new URL(`http://localhost:3000/api/excel/export?type=${ec.type}${ec.query || ""}`),
      { method: "GET", headers: makeAuthHeaders(adminUser) }
    );
    const res = await exportRoute(req);
    if (res.status !== 200) {
      const errBody = await res.text();
      assert(false, `Export '${ec.type}' failed with status ${res.status}: ${errBody}`);
      continue;
    }
    const ab = await res.arrayBuffer();
    const buf = Buffer.from(ab);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as any);

    const sheet = wb.getWorksheet(ec.expectedSheet);
    let hasFormulaCell = false;
    wb.eachSheet((ws) => {
      ws.eachRow((row) => {
        row.eachCell((cell) => {
          if (cell.type === ExcelJS.ValueType.Formula || cell.formula) {
            hasFormulaCell = true;
          }
        });
      });
    });

    assert(
      res.status === 200 && !!sheet && !hasFormulaCell,
      `Export '${ec.type}' returned HTTP 200, valid '${ec.expectedSheet}' sheet, 0 formula cells`
    );

    if (ec.type === "products") {
      let foundSanitized = false;
      let numericPricePreserved = false;
      sheet?.eachRow((row, rowNumber) => {
        if (rowNumber === 1) return;
        const nameVal = String(row.getCell(2).value || "");
        const priceVal = row.getCell(8).value;
        if (nameVal === "'=CMD|' /C calc'!A0") foundSanitized = true;
        if (typeof priceVal === "number" && priceVal === 150000) numericPricePreserved = true;
      });
      assert(
        foundSanitized && numericPricePreserved,
        "Export 'products' preserved Stage 9.4.1 formula escaping and native numeric prices"
      );
    }
  }

  // RBAC check on export
  {
    const req = new NextRequest(
      new URL("http://localhost:3000/api/excel/export?type=products"),
      { method: "GET", headers: makeAuthHeaders(cashierUser) }
    );
    const res = await exportRoute(req);
    assert(res.status === 403, "Export RBAC: KASSIR rejected from products export with HTTP 403");
  }

  console.log(cyan("\n--- B. IMPORT & PREVIEW SECURITY HARDENING TESTS ---"));

  // 1. Valid .xlsx preview (must NOT modify DB)
  const productsBeforePreview = (await DBStore.getProducts()).length;
  const receiptsBeforePreview = (await DBStore.getGoodsReceipts()).length;
  {
    const validBuf = await makeXlsxBuffer(
      "Tovarlar",
      ["Mahsulot nomi", "SKU", "Shtrix-kod", "Razmer", "Rang", "Miqdor", "Tannarx"],
      [["Yangi O‘zbekcha Ko‘ylak", "KYL-943", "478999111001", "M", "Oq", 10, 90000]]
    );
    const req = makeMultipartRequest(
      "http://localhost:3000/api/excel/preview-receipt",
      receiverUser,
      validBuf,
      "yuk_xati.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    const res = await previewReceiptRoute(req);
    const data = await res.json();
    const productsAfterPreview = (await DBStore.getProducts()).length;
    const receiptsAfterPreview = (await DBStore.getGoodsReceipts()).length;

    assert(
      res.status === 200 &&
        data.success === true &&
        data.items.length === 1 &&
        data.items[0].name === "Yangi O‘zbekcha Ko‘ylak" &&
        productsAfterPreview === productsBeforePreview &&
        receiptsAfterPreview === receiptsBeforePreview,
      "Preview: Valid .xlsx parsed cleanly without mutating DB"
    );
  }

  // 2. Valid .xlsx import
  {
    const validBuf = await makeXlsxBuffer(
      "Tovarlar",
      ["Mahsulot nomi", "SKU", "Shtrix-kod", "Razmer", "Rang", "Miqdor", "Tannarx"],
      [["Yangi O‘zbekcha Ko‘ylak", "KYL-943", "478999111001", "M", "Oq", 10, 90000]]
    );
    const req = makeMultipartRequest(
      "http://localhost:3000/api/excel/import-receipt",
      receiverUser,
      validBuf,
      "yuk_xati.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Test Supplier"
    );
    const res = await importReceiptRoute(req);
    const data = await res.json();
    assert(
      res.status === 200 && data.success === true && data.receipt?.totalItems === 10,
      "Import: Valid .xlsx imported 10 items and created GoodsReceipt"
    );
  }

  // 3. Invalid non-XLSX file
  {
    const fakeBuf = Buffer.from("This is not an excel file at all", "utf8");
    const req = makeMultipartRequest(
      "http://localhost:3000/api/excel/import-receipt",
      receiverUser,
      fakeBuf,
      "malicious.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    const res = await importReceiptRoute(req);
    const data = await res.json();
    assert(
      res.status === 400 && data.success === false && !JSON.stringify(data).includes("at "),
      "Import: Non-ZIP fake .xlsx rejected with HTTP 400 and no stack trace"
    );
  }

  // 4. File > 10 MB rejected BEFORE parser
  {
    const oversizedBuf = Buffer.alloc(MAX_EXCEL_FILE_SIZE_BYTES + 1024, 0x50);
    const validation = validateExcelUploadBuffer(
      oversizedBuf,
      "huge.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    assert(
      validation.valid === false && Boolean(validation.error?.includes("10 MB")),
      "Import Security: File > 10 MB rejected pre-parser"
    );
  }

  // 5. > 5,000 rows rejected
  {
    const manyRows: any[][] = [];
    for (let i = 0; i < 5005; i++) {
      manyRows.push([`Product ${i}`, `SKU-${i}`, "", "M", "Qora", 1, 10000]);
    }
    const bigBuf = await makeXlsxBuffer(
      "Big",
      ["Mahsulot nomi", "SKU", "Shtrix-kod", "Razmer", "Rang", "Miqdor", "Tannarx"],
      manyRows
    );
    const req = makeMultipartRequest(
      "http://localhost:3000/api/excel/import-receipt",
      receiverUser,
      bigBuf,
      "over_5000.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    const res = await importReceiptRoute(req);
    const data = await res.json();
    assert(
      res.status === 400 && data.success === false && data.error?.includes("5000"),
      "Import Security: > 5,000 rows rejected with HTTP 400"
    );
  }

  // 6. Suspicious ZIP (crafted EOCD claiming 999 entries / ZIP bomb metadata)
  {
    const zipHeader = Buffer.alloc(64, 0);
    // PK\x03\x04
    zipHeader[0] = 0x50;
    zipHeader[1] = 0x4b;
    zipHeader[2] = 0x03;
    zipHeader[3] = 0x04;
    // EOCD at offset 42: PK\x05\x06
    zipHeader[42] = 0x50;
    zipHeader[43] = 0x4b;
    zipHeader[44] = 0x05;
    zipHeader[45] = 0x06;
    zipHeader.writeUInt16LE(999, 52); // totalEntries = 999 (> MAX_ZIP_ENTRIES)
    const check = validateExcelUploadBuffer(zipHeader, "bomb.xlsx");
    assert(
      check.valid === false && Boolean(check.error?.includes("Shubhali arxiv")),
      "Import Security: Suspicious ZIP entry count rejected before decompression"
    );
  }

  // 7. Missing required columns / empty name / invalid qty / duplicate barcode + atomic no-DB-change check
  const prodCountBeforeFail = (await DBStore.getProducts()).length;
  const recCountBeforeFail = (await DBStore.getGoodsReceipts()).length;

  // 7a. Missing name
  {
    const badBuf = await makeXlsxBuffer(
      "Bad",
      ["SKU", "Miqdor", "Tannarx"],
      [["SKU-1", 5, 50000]]
    );
    const req = makeMultipartRequest(
      "http://localhost:3000/api/excel/import-receipt",
      receiverUser,
      badBuf,
      "missing_name.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    const res = await importReceiptRoute(req);
    assert(res.status === 400, "Import Validation: Missing product name rejected with HTTP 400");
  }

  // 7b. Invalid qty & price
  {
    const badQtyBuf = await makeXlsxBuffer(
      "BadQty",
      ["Mahsulot nomi", "Miqdor", "Tannarx"],
      [["Test Item", "not-a-number", -500]]
    );
    const req = makeMultipartRequest(
      "http://localhost:3000/api/excel/import-receipt",
      receiverUser,
      badQtyBuf,
      "bad_qty.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    const res = await importReceiptRoute(req);
    assert(res.status === 400, "Import Validation: Non-numeric qty / negative price rejected with HTTP 400");
  }

  // 7c. Empty Excel file
  {
    const emptyBuf = await makeXlsxBuffer("Empty", [], []);
    const req = makeMultipartRequest(
      "http://localhost:3000/api/excel/import-receipt",
      receiverUser,
      emptyBuf,
      "empty.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    const res = await importReceiptRoute(req);
    assert(res.status === 400, "Import Validation: Empty Excel file rejected with HTTP 400");
  }

  // 7d. Duplicate barcodes in same file (row 1 valid, row 2 duplicate -> must NOT write row 1!)
  {
    const dupBuf = await makeXlsxBuffer(
      "Dup",
      ["Mahsulot nomi", "Shtrix-kod", "Miqdor", "Tannarx"],
      [
        ["Item One", "478000999888", 5, 50000],
        ["Item Two", "478000999888", 3, 60000],
      ]
    );
    const req = makeMultipartRequest(
      "http://localhost:3000/api/excel/import-receipt",
      receiverUser,
      dupBuf,
      "dup_barcode.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    const res = await importReceiptRoute(req);
    const data = await res.json();
    assert(
      res.status === 400 && data.error?.includes("takroriy shtrix-kod"),
      "Import Validation: Duplicate barcodes within file rejected with HTTP 400"
    );
  }

  // Verify DB was NOT modified by any failed import!
  const prodCountAfterFail = (await DBStore.getProducts()).length;
  const recCountAfterFail = (await DBStore.getGoodsReceipts()).length;
  assert(
    prodCountAfterFail === prodCountBeforeFail && recCountAfterFail === recCountBeforeFail,
    "Import Atomicity: Failed imports caused ZERO partial DB modifications"
  );

  console.log(cyan("\n========================================================="));
  console.log(cyan(`TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`));
  console.log(cyan("========================================================="));

  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error(red("Unexpected error:"), err);
  process.exit(1);
});
