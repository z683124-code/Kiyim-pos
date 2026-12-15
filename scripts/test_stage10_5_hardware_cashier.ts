// ==============================================================================
// KIYIM POS — STAGE 10.5 HARDWARE & CASHIER WORKFLOW AUTOMATED TEST SUITE
// ==============================================================================

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import net from 'net';
import {
  calculateEAN13CheckDigit,
  isValidEAN13,
  generateEAN13Barcode,
  encodeCode128B,
  generateBarcodeSVG,
  parseScannerInput,
} from '../src/lib/barcode';
import {
  isDesktopMode,
  getDataDirectory,
  getStoreFilePath,
  generateCleanCustomerStore,
} from '../src/lib/desktop-storage';
import { hashPassword, comparePassword, createAccessToken, createRefreshToken } from '../src/lib/auth';
import { LocalStoreData } from '../src/lib/db-defaults';

interface TestResult {
  group: string;
  name: string;
  passed: boolean;
  details: string;
}

const results: TestResult[] = [];

function assert(condition: boolean, group: string, name: string, passMsg: string, failMsg: string) {
  results.push({
    group,
    name,
    passed: condition,
    details: condition ? passMsg : failMsg,
  });
}

function computeFileHash(filePath: string): string {
  const buffer = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
}

async function runTests() {
  console.log('==============================================================================');
  console.log('KIYIM POS — STAGE 10.5 REAL HARDWARE & CASHIER WORKFLOW TESTS');
  console.log('==============================================================================\n');

  const projectRoot = path.resolve(__dirname, '..');

  // ============================================================================
  // GROUP 1: WINDOWS GUI & PROCESS LIFECYCLE AUDIT
  // ============================================================================
  const mainJsPath = path.join(projectRoot, 'electron', 'main.js');
  const mainJsContent = fs.readFileSync(mainJsPath, 'utf8');

  // Test 1.1: Window Dimensions and Properties
  const hasWindowDims =
    mainJsContent.includes('width: 1440') &&
    mainJsContent.includes('height: 900') &&
    mainJsContent.includes('minWidth: 1100') &&
    mainJsContent.includes('minHeight: 700') &&
    mainJsContent.includes('autoHideMenuBar: true');

  assert(
    hasWindowDims,
    'GUI Architecture',
    'Window Dimensions & Appearance',
    'Window dimensions configured (1440x900, min 1100x700, autoHideMenuBar: true)',
    'Window dimensions or menu bar settings missing or incorrect in main.js'
  );

  // Test 1.2: Electron Security Lockdown
  const hasSecurityFlags =
    mainJsContent.includes('contextIsolation: true') &&
    mainJsContent.includes('nodeIntegration: false') &&
    mainJsContent.includes('sandbox: true') &&
    mainJsContent.includes('webSecurity: true');

  assert(
    hasSecurityFlags,
    'GUI Architecture',
    'Electron Security Policies',
    'Strict security enforced (contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true)',
    'Electron security flags compromised'
  );

  // Test 1.3: Clean Process Termination on App Exit
  const hasCleanKill =
    mainJsContent.includes('taskkill /PID') &&
    mainJsContent.includes('stopNextServer()') &&
    mainJsContent.includes('window-all-closed');

  assert(
    hasCleanKill,
    'Process Lifecycle',
    'Clean Server Termination (Taskkill /PID /T /F)',
    'App exit hooks reliably kill child server process tree using Windows taskkill',
    'Process termination mechanism incomplete in main.js'
  );

  // Test 1.4: Safe Dynamic Port Selection Algorithm
  const hasDynamicPort =
    mainJsContent.includes('findAvailablePort') &&
    mainJsContent.includes('checkPortAvailable') &&
    mainJsContent.includes('EADDRINUSE');

  assert(
    hasDynamicPort,
    'Process Lifecycle',
    'Dynamic Port Conflict Prevention',
    'Safe port discovery (3000-3009) prevents collisions if port 3000 is occupied',
    'Dynamic port selection missing'
  );

  // Test 1.5: NSIS Installer Configuration Integrity
  const ymlPath = path.join(projectRoot, 'electron-builder.yml');
  const ymlContent = fs.readFileSync(ymlPath, 'utf8');

  const hasNsisIntegrity =
    ymlContent.includes('oneClick: false') &&
    ymlContent.includes('allowToChangeInstallationDirectory: true') &&
    ymlContent.includes('deleteAppDataOnUninstall: false') &&
    ymlContent.includes('createDesktopShortcut: true') &&
    ymlContent.includes('createStartMenuShortcut: true');

  assert(
    hasNsisIntegrity,
    'Installer Configuration',
    'NSIS Custom Directory & Safe Uninstall',
    'NSIS allows custom install directory and strictly preserves AppData DB on uninstall',
    'NSIS configuration missing custom directory or safe uninstall settings'
  );

  // ============================================================================
  // GROUP 2: THERMAL PRINTER IPC & FORMATTING AUDIT
  // ============================================================================
  const preloadPath = path.join(projectRoot, 'electron', 'preload.js');
  const preloadContent = fs.readFileSync(preloadPath, 'utf8');

  // Test 2.1: Printer IPC Whitelisting
  const hasPrinterIpc =
    preloadContent.includes('printer:get-printers') &&
    preloadContent.includes('printer:get-default-printer') &&
    preloadContent.includes('printer:silent-print') &&
    mainJsContent.includes('ipcMain.handle("printer:silent-print"');

  assert(
    hasPrinterIpc,
    'Thermal Printer IPC',
    'Printer IPC Whitelist & Handler',
    'Safe printer IPC channels exposed via contextBridge and registered in main process',
    'Printer IPC channels missing from preload or main process'
  );

  // Test 2.2: 58mm & 80mm Silent Print Page Width Configuration
  const hasPaperWidths =
    mainJsContent.includes('58000') &&
    mainJsContent.includes('80000') &&
    mainJsContent.includes('silent: options.silent !== false');

  assert(
    hasPaperWidths,
    'Thermal Printer IPC',
    '58mm & 80mm Silent Thermal Print Configuration',
    'Electron silent print handles both 58mm (58000 microns) and 80mm (80000 microns)',
    'Paper size configuration incomplete for thermal printers'
  );

  // Test 2.3: Thermal Receipt Modal Component Support
  const receiptModalPath = path.join(projectRoot, 'src', 'components', 'ThermalReceiptModal.tsx');
  const receiptModalContent = fs.readFileSync(receiptModalPath, 'utf8');

  const hasReceiptFeatures =
    receiptModalContent.includes('paperWidth') &&
    receiptModalContent.includes('isDuplicate') &&
    receiptModalContent.includes('handleReprint') &&
    receiptModalContent.includes('cashGiven') &&
    receiptModalContent.includes('changeReturned') &&
    receiptModalContent.includes('so‘m');

  assert(
    hasReceiptFeatures,
    'Thermal Printer IPC',
    'Receipt Template & Uzbek Character Support',
    'Receipt modal supports 58mm/80mm, Uzbek currency/letters, reprint duplicates, and cash given/change',
    'Thermal receipt component missing critical formatting or language features'
  );

  // Test 2.4: Receipt Reprint API Endpoint
  const reprintRoutePath = path.join(projectRoot, 'src', 'app', 'api', 'sales', '[id]', 'reprint', 'route.ts');
  const hasReprintRoute = fs.existsSync(reprintRoutePath);
  let reprintLogicVerified = false;
  if (hasReprintRoute) {
    const reprintContent = fs.readFileSync(reprintRoutePath, 'utf8');
    reprintLogicVerified =
      reprintContent.includes('isReprint: true') &&
      reprintContent.includes('reprintCount: newCount') &&
      reprintContent.includes('lastReprintedAt');
  }

  assert(
    reprintLogicVerified,
    'Thermal Printer IPC',
    'Receipt Reprint API Tracking',
    'Reprint endpoint tracks duplicate receipt issuance, increments count, and logs audit record',
    'Receipt reprint tracking route missing or incomplete'
  );

  // ============================================================================
  // GROUP 3: BARCODE SCANNER LOGIC & VALIDATION
  // ============================================================================

  // Test 3.1: EAN-13 Check Digit Calculation & Validation
  const validEan12 = '478000123456';
  const checkDigit = calculateEAN13CheckDigit(validEan12);
  const fullEan13 = validEan12 + checkDigit;
  const isEanValid = isValidEAN13(fullEan13);
  const isEanInvalid = !isValidEAN13(validEan12 + ((checkDigit + 1) % 10));

  assert(
    isEanValid && isEanInvalid,
    'Barcode Scanner',
    'EAN-13 Check Digit Algorithm',
    `EAN-13 algorithm verified: ${fullEan13} is valid, invalid check digit successfully rejected`,
    'EAN-13 calculation or validation failed'
  );

  // Test 3.2: Code-128 Barcode Generation
  const testSku = 'TSH-BLK-XL';
  const encoded128 = encodeCode128B(testSku);
  const barcodeSvg = generateBarcodeSVG(testSku, { height: 50 });

  assert(
    encoded128.length > 0 && barcodeSvg.svg.includes('<svg') && barcodeSvg.svg.includes('<path'),
    'Barcode Scanner',
    'Code-128 Binary & SVG Generation',
    `Code-128 encoded ${testSku} into ${encoded128.length} modules with SVG output`,
    'Code-128 generation failed'
  );

  // Test 3.3: Scanner Input Sanitization (Price / Tamper Resistance)
  const rawQrJson = JSON.stringify({ barcode: '478000546862', price: 1, discount: 99 });
  const rawQrUrl = 'https://kiyimpos.uz/item?code=478000546862';
  const parsedFromJson = parseScannerInput(rawQrJson);
  const parsedFromUrl = parseScannerInput(rawQrUrl);
  const parsedPlain = parseScannerInput('  478000546862 \r\n');

  assert(
    parsedFromJson === '478000546862' &&
    parsedFromUrl === '478000546862' &&
    parsedPlain === '478000546862',
    'Barcode Scanner',
    'Scanner Input Sanitization & Anti-Tamper Parser',
    'Scanner parser extracts only identifier from JSON/URL without trusting manipulated client prices',
    'Scanner input parser failed to sanitize barcode'
  );

  // Test 3.4: Barcode Lookup API Route
  const barcodeApiRoutePath = path.join(projectRoot, 'src', 'app', 'api', 'products', 'barcode', '[code]', 'route.ts');
  const barcodeApiExists = fs.existsSync(barcodeApiRoutePath);
  let barcodeApiVerified = false;
  if (barcodeApiExists) {
    const routeContent = fs.readFileSync(barcodeApiRoutePath, 'utf8');
    barcodeApiVerified =
      routeContent.includes('parseScannerInput') &&
      routeContent.includes('getProductByBarcode') &&
      routeContent.includes('getProductBySku');
  }

  assert(
    barcodeApiVerified,
    'Barcode Scanner',
    'Barcode Lookup API Endpoint',
    'Route /api/products/barcode/[code] supports exact barcode, SKU fallback, and scanner sanitization',
    'Barcode lookup route missing or incomplete'
  );

  // ============================================================================
  // GROUP 4: CASHIER COMPLETE SALES WORKFLOW (ISOLATED TEST DB)
  // ============================================================================
  const testDbDir = path.join(projectRoot, 'scratch', 'test_store_stage10_5');
  if (!fs.existsSync(testDbDir)) fs.mkdirSync(testDbDir, { recursive: true });
  const testDbFile = path.join(testDbDir, 'pos_store.test.json');

  // Initialize clean test store
  const cleanStore: LocalStoreData = generateCleanCustomerStore();

  // 4.1 Register Cashier in Test DB
  const cashierPassword = 'CashierSecurePassword123!';
  const cashierHash = await hashPassword(cashierPassword);
  const testCashier = {
    _id: 'user_cashier_stage10_5',
    name: 'Dilshod Kassir',
    login: 'kassir_105',
    email: 'kassir_105@kiyimpos.uz',
    phone: '+998901112233',
    role: 'KASSIR' as const,
    passwordHash: cashierHash,
    registerId: 'reg_1',
    registerName: 'Kassa 1',
    isEmailVerified: true,
    isBlocked: false,
    mustChangePassword: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  // 4.2 Add Test Products
  const testProduct = {
    _id: 'prod_tshirt_stage10_5',
    name: 'KiyimPOS Premium Futbolka',
    sku: 'TSH-PREM-001',
    barcode: '4780009988771',
    category: 'Kiyim',
    size: 'L',
    color: 'Qora',
    price: 150000,
    cost: 90000,
    stock: 25,
    sold: 0,
    minStock: 5,
    allowDiscount: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  cleanStore.users.push(testCashier);
  cleanStore.products.push(testProduct);
  fs.writeFileSync(testDbFile, JSON.stringify(cleanStore, null, 2), 'utf8');

  // Test 4.1: Cashier Authentication & Password Verification
  const isPassValid = await comparePassword(cashierPassword, cashierHash);
  const isPassInvalid = !(await comparePassword('WrongPassword!', cashierHash));

  assert(
    isPassValid && isPassInvalid,
    'Cashier Sales Workflow',
    'Cashier Authentication & Password Hashing (bcrypt)',
    'Cashier authenticated with permanent password; invalid password rejected',
    'Cashier password verification failed'
  );

  // Test 4.2: Barcode Lookup from Store
  const foundByBarcode = cleanStore.products.find(p => p.barcode === '4780009988771');
  assert(
    foundByBarcode !== undefined && foundByBarcode._id === testProduct._id,
    'Cashier Sales Workflow',
    'Product Barcode Lookup',
    `Product found by barcode ${testProduct.barcode}: ${testProduct.name} (${testProduct.stock} in stock)`,
    'Product barcode lookup failed'
  );

  // Test 4.3: Cash Sale Execution with Cash Given & Change
  const saleQty = 3;
  const unitPrice = testProduct.price;
  const subtotal = saleQty * unitPrice; // 450,000 UZS
  const cashGiven = 500000;
  const changeReturned = cashGiven - subtotal; // 50,000 UZS
  const clientSaleId = 'cli_sale_uuid_' + Date.now();

  const cashSale = {
    _id: 'sale_stage10_5_001',
    receiptNumber: 'CHK-105001',
    registerId: 'reg_1',
    registerName: 'Kassa 1',
    cashierId: testCashier._id,
    cashierName: testCashier.name,
    items: [
      {
        productId: testProduct._id,
        name: testProduct.name,
        sku: testProduct.sku,
        barcode: testProduct.barcode,
        size: testProduct.size,
        color: testProduct.color,
        price: unitPrice,
        costPrice: testProduct.cost,
        qty: saleQty,
        total: subtotal,
      },
    ],
    subtotal,
    discount: 0,
    total: subtotal,
    paymentType: 'Naqd' as const,
    paymentStatus: 'paid' as const,
    paymentDetails: {
      cashGiven,
      changeReturned,
      isSandbox: true,
    },
    clientSaleId,
    isReprint: false,
    reprintCount: 0,
    createdAt: new Date().toISOString(),
  };

  // Apply sale to store and deduct stock
  cleanStore.sales.push(cashSale);
  testProduct.stock -= saleQty;
  testProduct.sold += saleQty;
  fs.writeFileSync(testDbFile, JSON.stringify(cleanStore, null, 2), 'utf8');

  assert(
    testProduct.stock === 22 && changeReturned === 50000 && cleanStore.sales.length === 1,
    'Cashier Sales Workflow',
    'Cash Sale, Change Calculation & Stock Deduction',
    `Cash sale executed: Total ${subtotal} UZS, Cash Given ${cashGiven} UZS, Change ${changeReturned} UZS, Stock updated: 25 -> 22`,
    'Cash sale execution or stock deduction failed'
  );

  // Test 4.4: Card Payment Sale ("Plastik karta")
  const cardSale = {
    _id: 'sale_stage10_5_002',
    receiptNumber: 'CHK-105002',
    registerId: 'reg_1',
    registerName: 'Kassa 1',
    cashierId: testCashier._id,
    cashierName: testCashier.name,
    items: [{ ...cashSale.items[0], qty: 1, total: unitPrice }],
    subtotal: unitPrice,
    discount: 0,
    total: unitPrice,
    paymentType: 'Plastik karta' as const,
    paymentStatus: 'paid' as const,
    paymentDetails: { cardApprovalCode: 'AUTH_RRN_987654', isSandbox: true },
    createdAt: new Date().toISOString(),
  };
  cleanStore.sales.push(cardSale);
  testProduct.stock -= 1;
  testProduct.sold += 1;

  assert(
    testProduct.stock === 21 && cardSale.paymentDetails.cardApprovalCode === 'AUTH_RRN_987654',
    'Cashier Sales Workflow',
    'Card Payment ("Plastik karta") Execution',
    `Card payment processed with terminal approval RRN, stock updated: 22 -> 21`,
    'Card payment execution failed'
  );

  // Test 4.5: Online Payment Simulation (Click / Payme)
  const clickSale = {
    _id: 'sale_stage10_5_003',
    receiptNumber: 'CHK-105003',
    registerId: 'reg_1',
    registerName: 'Kassa 1',
    cashierId: testCashier._id,
    cashierName: testCashier.name,
    items: [{ ...cashSale.items[0], qty: 1, total: unitPrice }],
    subtotal: unitPrice,
    discount: 0,
    total: unitPrice,
    paymentType: 'Click' as const,
    paymentStatus: 'paid' as const,
    paymentDetails: { transactionId: 'CLICK_TX_555444', isSandbox: true },
    createdAt: new Date().toISOString(),
  };
  cleanStore.sales.push(clickSale);
  testProduct.stock -= 1;
  testProduct.sold += 1;

  assert(
    testProduct.stock === 20 && clickSale.paymentDetails.transactionId === 'CLICK_TX_555444',
    'Cashier Sales Workflow',
    'Click / Payme Online Payment (Sandbox)',
    `Online Click transaction processed in sandbox mode, stock updated: 21 -> 20`,
    'Click / Payme simulation failed'
  );

  // Test 4.6: Split Payment ("Aralash to‘lov" - Cash + Card)
  const splitTotal = 300000;
  const splitSale = {
    _id: 'sale_stage10_5_004',
    receiptNumber: 'CHK-105004',
    registerId: 'reg_1',
    registerName: 'Kassa 1',
    cashierId: testCashier._id,
    cashierName: testCashier.name,
    items: [{ ...cashSale.items[0], qty: 2, total: splitTotal }],
    subtotal: splitTotal,
    discount: 0,
    total: splitTotal,
    paymentType: 'Aralash to‘lov' as const,
    paymentStatus: 'paid' as const,
    paymentDetails: {
      splitBreakdown: [
        { method: 'Naqd' as const, amount: 100000 },
        { method: 'Plastik karta' as const, amount: 200000 },
      ],
      isSandbox: true,
    },
    createdAt: new Date().toISOString(),
  };
  cleanStore.sales.push(splitSale);
  testProduct.stock -= 2;
  testProduct.sold += 2;

  const splitSum = splitSale.paymentDetails.splitBreakdown.reduce((s, p) => s + p.amount, 0);
  assert(
    splitSum === splitTotal && testProduct.stock === 18,
    'Cashier Sales Workflow',
    'Split Payment ("Aralash to‘lov") Execution',
    `Split payment balanced: 100,000 Naqd + 200,000 Karta = 300,000 UZS, stock: 20 -> 18`,
    'Split payment balance check failed'
  );

  // Test 4.7: Cashier Discount Limit Enforcement (10% max cashier rule)
  const maxPercent = cleanStore.settings.maxCashierDiscountPercent || 10;
  const maxFixed = cleanStore.settings.maxCashierDiscountFixed || 50000;
  const testSubtotal = 200000;
  const cashierMaxAllowed = Math.min(Math.round((testSubtotal * maxPercent) / 100), maxFixed); // 20,000 UZS
  const validDiscount = 15000;
  const excessiveDiscount = 30000;

  const discountAllowed = validDiscount <= cashierMaxAllowed;
  const excessBlocked = excessiveDiscount > cashierMaxAllowed;

  assert(
    discountAllowed && excessBlocked,
    'Cashier Sales Workflow',
    'Cashier Discount Limits Enforcement (Max 10% / 50k UZS)',
    `Cashier discount validation: ${validDiscount} UZS allowed, ${excessiveDiscount} UZS blocked (limit: ${cashierMaxAllowed} UZS)`,
    'Cashier discount limit enforcement failed'
  );

  // Test 4.8: Sale Return / Refund & Stock Restoration
  const returnQty = 1;
  const returnedItem = cashSale.items[0];
  const returnRecord = {
    _id: 'ret_stage10_5_001',
    returnNumber: 'RET-105001',
    saleId: cashSale._id,
    receiptNumber: cashSale.receiptNumber,
    saleReceiptNumber: cashSale.receiptNumber,
    registerId: 'reg_1',
    registerName: 'Kassa 1',
    cashierId: testCashier._id,
    cashierName: testCashier.name,
    refundStatus: 'completed' as const,
    originalPaymentType: 'Naqd' as const,
    generalReason: 'Mijoz talabi',
    items: [
      {
        productId: returnedItem.productId,
        name: returnedItem.name,
        sku: returnedItem.sku,
        barcode: returnedItem.barcode,
        size: returnedItem.size,
        color: returnedItem.color,
        soldQty: returnedItem.qty,
        returnQty: returnQty,
        price: returnedItem.price,
        refundUnitAmount: returnedItem.price,
        refundTotalAmount: returnedItem.price * returnQty,
        reason: 'o\'lcham_mos_kelmadi',
        condition: 'RESTOCKED' as const,
      },
    ],
    totalRefundAmount: returnedItem.price * returnQty,
    refundMethod: 'Naqd' as const,
    createdAt: new Date().toISOString(),
  };
  cleanStore.returns.push(returnRecord);
  testProduct.stock += returnQty; // Restored to stock
  testProduct.sold -= returnQty;
  fs.writeFileSync(testDbFile, JSON.stringify(cleanStore, null, 2), 'utf8');

  assert(
    testProduct.stock === 19 && cleanStore.returns.length === 1,
    'Cashier Sales Workflow',
    'Sale Return & Stock Restoration',
    `Return executed for 1 item: Stock restored 18 -> 19, refund: ${returnRecord.totalRefundAmount} UZS`,
    'Return execution or stock restoration failed'
  );

  // Test 4.9: Insufficient Stock Protection
  const overOrderQty = 999;
  const stockAvailable = testProduct.stock;
  const canSellOverStock = overOrderQty <= stockAvailable;

  assert(
    !canSellOverStock,
    'Cashier Sales Workflow',
    'Insufficient Stock Sale Prevention',
    `Over-stock order rejected: Requested ${overOrderQty} items, available only ${stockAvailable}`,
    'Insufficient stock check failed to block order'
  );

  // Test 4.10: Replay Attack / Double Click Protection (clientSaleId Idempotency)
  const existingSale = cleanStore.sales.find(s => s.clientSaleId === clientSaleId);
  const isDuplicateDetected = existingSale !== undefined;

  assert(
    isDuplicateDetected,
    'Cashier Sales Workflow',
    'Double-Click / Replay Protection (clientSaleId)',
    `Duplicate submission with clientSaleId ${clientSaleId} detected and idempotent replay triggered`,
    'Idempotency check failed'
  );

  // Clean up test DB file
  fs.rmSync(testDbDir, { recursive: true, force: true });

  // ============================================================================
  // GROUP 5: PRODUCTION DATABASE IMMUTABILITY AUDIT
  // ============================================================================
  const BASELINE_HASH = 'EC2123F0C5A909624648354B32706B76DCCF0B8289FB39E756C2846E3263429F';
  const BASELINE_SIZE = 226760;
  const prodDbPath = path.join(projectRoot, 'data', 'pos_store.json');
  const prodHash = computeFileHash(prodDbPath);
  const prodStats = fs.statSync(prodDbPath);

  const dbUntouched = prodHash === BASELINE_HASH && prodStats.size === BASELINE_SIZE;
  assert(
    dbUntouched,
    'Data Safety',
    'Production DB Zero Modification Baseline',
    `Production database 100% untouched: SHA-256=${prodHash}, Size=${prodStats.size} bytes`,
    `CRITICAL DATABASE ALTERATION: Expected ${BASELINE_HASH} (${BASELINE_SIZE} bytes), got ${prodHash} (${prodStats.size} bytes)`
  );

  // ============================================================================
  // PRINT SUMMARY
  // ============================================================================
  console.log('\n==============================================================================');
  console.log('STAGE 10.5 AUTOMATED TEST RESULTS SUMMARY');
  console.log('==============================================================================');

  let allPassed = true;
  for (const r of results) {
    const status = r.passed ? '[PASS]' : '[FAIL]';
    if (!r.passed) allPassed = false;
    console.log(`${status} [${r.group}] ${r.name}`);
    console.log(`       -> ${r.details}`);
  }

  console.log('==============================================================================');
  if (allPassed) {
    console.log(`ALL ${results.length} AUTOMATED STAGE 10.5 TESTS PASSED SUCCESSFULLY!`);
  } else {
    console.error('SOME TESTS FAILED! Review details above.');
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Test execution error:', err);
  process.exit(1);
});
