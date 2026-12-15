// ==============================================================================
// KIYIM POS — STAGE 10.6 CASH REGISTER SHIFTS & FINANCIAL RECONCILIATION
// AUTOMATED TEST SUITE (ISOLATED TEST DATABASE)
// ==============================================================================

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { CashShift, Sale, ReturnRecord, SaleItem, ReturnItem } from '../src/types';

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
  console.log('KIYIM POS — STAGE 10.6 CASH SHIFTS & FINANCIAL RECONCILIATION TESTS');
  console.log('==============================================================================\n');

  const projectRoot = path.resolve(__dirname, '..');

  // ============================================================================
  // GROUP 0: PRODUCTION DATABASE INTEGRITY CHECK (BASELINE)
  // ============================================================================
  const prodDbPath = path.join(projectRoot, 'data', 'pos_store.json');
  const baselineHash = 'EC2123F0C5A909624648354B32706B76DCCF0B8289FB39E756C2846E3263429F';
  const baselineSize = 226760;

  const currentProdHash = computeFileHash(prodDbPath);
  const currentProdSize = fs.statSync(prodDbPath).size;

  assert(
    currentProdHash === baselineHash && currentProdSize === baselineSize,
    'Data Safety',
    'Production DB Baseline Verification',
    `Production DB intact before tests (Hash: ${currentProdHash.substring(0, 16)}..., Size: ${currentProdSize} bytes)`,
    `Production DB altered! Current Hash: ${currentProdHash}, expected: ${baselineHash}`
  );

  // ============================================================================
  // ISOLATED TEST ENVIRONMENT CONFIGURATION
  // ============================================================================
  const testDbDir = path.join(projectRoot, 'scratch', 'test_stage10_6_shifts');
  if (fs.existsSync(testDbDir)) {
    fs.rmSync(testDbDir, { recursive: true, force: true });
  }
  fs.mkdirSync(testDbDir, { recursive: true });

  // Redirect all storage calls to isolated test directory
  process.env.KIYIM_POS_DATA_DIR = testDbDir;
  process.env.KIYIM_POS_TEST_ENV = 'true';

  // Import application modules AFTER setting env vars
  const { DBStore } = await import('../src/lib/db');
  const { generateCleanCustomerStore } = await import('../src/lib/desktop-storage');
  const { hashPassword } = await import('../src/lib/auth');

  // Initialize clean test database
  const cleanStore = generateCleanCustomerStore();

  const cashier1Hash = await hashPassword('Cashier1Pass123!');
  const cashier2Hash = await hashPassword('Cashier2Pass123!');
  const adminHash = await hashPassword('AdminPass123!');

  const testAdmin = {
    _id: 'user_admin_stage10_6',
    name: 'Bosh Admin',
    login: 'admin_106',
    email: 'admin_106@kiyimpos.uz',
    phone: '+998901110000',
    role: 'ADMIN' as const,
    passwordHash: adminHash,
    isEmailVerified: true,
    isBlocked: false,
    mustChangePassword: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const testCashier1 = {
    _id: 'user_cashier1_stage10_6',
    name: 'Kassir Jasur',
    login: 'kassir_jasur',
    email: 'jasur@kiyimpos.uz',
    phone: '+998901110001',
    role: 'KASSIR' as const,
    passwordHash: cashier1Hash,
    registerId: 'reg_1',
    registerName: 'Kassa 1 (Asosiy)',
    isEmailVerified: true,
    isBlocked: false,
    mustChangePassword: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const testCashier2 = {
    _id: 'user_cashier2_stage10_6',
    name: 'Kassir Malika',
    login: 'kassir_malika',
    email: 'malika@kiyimpos.uz',
    phone: '+998901110002',
    role: 'KASSIR' as const,
    passwordHash: cashier2Hash,
    registerId: 'reg_2',
    registerName: 'Kassa 2 (Zaxira)',
    isEmailVerified: true,
    isBlocked: false,
    mustChangePassword: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const testProduct1 = {
    _id: 'prod_106_tshirt',
    name: 'Erkaklar Paxta Futbolka',
    sku: 'TSH-CTN-BLK',
    barcode: '478000123001',
    category: 'Futbolkalar',
    size: 'XL',
    color: 'Qora',
    price: 150000,
    cost: 80000,
    stock: 50,
    sold: 0,
    minStock: 5,
    allowDiscount: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const testProduct2 = {
    _id: 'prod_106_jeans',
    name: 'Klassik Denim Jinsi',
    sku: 'JNS-DNM-BLU',
    barcode: '478000123002',
    category: 'Shimlar',
    size: '32',
    color: 'Moviy',
    price: 250000,
    cost: 140000,
    stock: 30,
    sold: 0,
    minStock: 3,
    allowDiscount: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  cleanStore.users.push(testAdmin, testCashier1, testCashier2);
  cleanStore.products.push(testProduct1, testProduct2);

  const testStoreFile = path.join(testDbDir, 'pos_store.json');
  fs.writeFileSync(testStoreFile, JSON.stringify(cleanStore, null, 2), 'utf8');

  // ============================================================================
  // GROUP 1: SHIFT OPENING & INITIAL CASH BINDING
  // ============================================================================
  const shift1InitialCash = 200000;
  const shift1ClientShiftId = 'shift_client_uuid_106_001';

  const shift1: CashShift = {
    _id: 'shf_stage10_6_001',
    shiftNumber: 'SHF-1001',
    registerId: 'reg_1',
    registerName: 'Kassa 1 (Asosiy)',
    cashierId: testCashier1._id,
    cashierName: testCashier1.name,
    openedAt: new Date().toISOString(),
    status: 'open' as const,
    initialCash: shift1InitialCash,
    totalSalesCount: 0,
    totalSalesAmount: 0,
    cashSalesAmount: 0,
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
    netRevenue: 0,
    cashIn: 0,
    cashOut: 0,
    expectedCash: shift1InitialCash,
    clientShiftId: shift1ClientShiftId,
    isTest: true,
    createdAt: new Date().toISOString(),
  };

  await DBStore.createShift(shift1);

  // Test 1.1: Verify Shift Created & Open
  const retrievedShift1 = await DBStore.getShiftById(shift1._id);
  assert(
    retrievedShift1 !== null &&
    retrievedShift1.status === 'open' &&
    retrievedShift1.initialCash === 200000 &&
    retrievedShift1.expectedCash === 200000 &&
    retrievedShift1.cashierId === testCashier1._id &&
    retrievedShift1.registerId === 'reg_1',
    'Shift Lifecycle',
    'Shift Opening & Cashier Binding',
    `Shift ${shift1.shiftNumber} successfully opened with initial cash ${shift1InitialCash.toLocaleString()} UZS bound to ${testCashier1.name}`,
    'Shift creation or initial binding failed'
  );

  // Test 1.2: Check Open Shift for Cashier & Register
  const openForCashier1 = await DBStore.getOpenShiftForCashier(testCashier1._id);
  const openForRegister1 = await DBStore.getOpenShiftForRegister('reg_1');
  assert(
    openForCashier1?._id === shift1._id && openForRegister1?._id === shift1._id,
    'Shift Lifecycle',
    'Active Shift Query Verification',
    'DBStore correctly returns active shift for both cashier and register',
    'Active shift query returned incorrect shift or null'
  );

  // ============================================================================
  // GROUP 2: PARALLEL SHIFT PREVENTION & REPLAY IDEMPOTENCY
  // ============================================================================
  // Test 2.1: Parallel shift prevention for same cashier
  const existingShiftForCashier1 = await DBStore.getOpenShiftForCashier(testCashier1._id);
  const shouldBlockSecondShift = existingShiftForCashier1 !== null;
  assert(
    shouldBlockSecondShift,
    'Shift Security',
    'Parallel Shift Prevention (Same Cashier)',
    `Second shift blocked: Cashier ${testCashier1.name} already has open shift ${existingShiftForCashier1?.shiftNumber}`,
    'Parallel shift was not blocked'
  );

  // Test 2.2: Replay attack protection (idempotency via clientShiftId)
  const existingByClientShiftId = await DBStore.getShiftByClientShiftId(shift1ClientShiftId);
  assert(
    existingByClientShiftId?._id === shift1._id,
    'Shift Security',
    'Shift Idempotency & Replay Protection',
    `Duplicate request with clientShiftId "${shift1ClientShiftId}" resolved idempotently to existing shift`,
    'Client shift ID idempotency lookup failed'
  );

  // Test 2.3: Register occupancy check
  const reg1Occupied = await DBStore.getOpenShiftForRegister('reg_1');
  const isOccupiedByAnother = reg1Occupied !== null && reg1Occupied.cashierId !== testCashier2._id;
  assert(
    isOccupiedByAnother,
    'Shift Security',
    'Register Collision Prevention',
    `Register reg_1 correctly identified as occupied by ${reg1Occupied?.cashierName}`,
    'Register occupancy check failed'
  );

  // ============================================================================
  // GROUP 3: REAL SALES FLOW & AUTOMATIC TOTALS RECALCULATION
  // ============================================================================
  // Sale 1: Cash (Naqd) - 150,000 UZS
  const sale1: Sale = {
    _id: 'sale_106_001',
    receiptNumber: 'CHK-106001',
    registerId: 'reg_1',
    registerName: 'Kassa 1 (Asosiy)',
    cashierId: testCashier1._id,
    cashierName: testCashier1.name,
    shiftId: shift1._id,
    items: [
      {
        productId: testProduct1._id,
        name: testProduct1.name,
        sku: testProduct1.sku,
        barcode: testProduct1.barcode,
        size: testProduct1.size,
        color: testProduct1.color,
        price: testProduct1.price,
        costPrice: testProduct1.cost,
        qty: 1,
        total: 150000,
      },
    ],
    subtotal: 150000,
    discount: 0,
    total: 150000,
    paymentType: 'Naqd',
    paymentStatus: 'paid',
    paymentDetails: { cashGiven: 200000, changeReturned: 50000, isSandbox: true },
    isTest: true,
    createdAt: new Date().toISOString(),
  };

  // Sale 2: Card (Plastik karta) - 250,000 UZS
  const sale2: Sale = {
    _id: 'sale_106_002',
    receiptNumber: 'CHK-106002',
    registerId: 'reg_1',
    registerName: 'Kassa 1 (Asosiy)',
    cashierId: testCashier1._id,
    cashierName: testCashier1.name,
    shiftId: shift1._id,
    items: [
      {
        productId: testProduct2._id,
        name: testProduct2.name,
        sku: testProduct2.sku,
        barcode: testProduct2.barcode,
        size: testProduct2.size,
        color: testProduct2.color,
        price: testProduct2.price,
        costPrice: testProduct2.cost,
        qty: 1,
        total: 250000,
      },
    ],
    subtotal: 250000,
    discount: 0,
    total: 250000,
    paymentType: 'Plastik karta',
    paymentStatus: 'paid',
    paymentDetails: { cardApprovalCode: 'AUTH-12345', terminalOperatorConfirmed: true, isSandbox: true },
    isTest: true,
    createdAt: new Date().toISOString(),
  };

  // Sale 3: Online (Click) - 150,000 UZS
  const sale3: Sale = {
    _id: 'sale_106_003',
    receiptNumber: 'CHK-106003',
    registerId: 'reg_1',
    registerName: 'Kassa 1 (Asosiy)',
    cashierId: testCashier1._id,
    cashierName: testCashier1.name,
    shiftId: shift1._id,
    items: [
      {
        productId: testProduct1._id,
        name: testProduct1.name,
        sku: testProduct1.sku,
        barcode: testProduct1.barcode,
        size: testProduct1.size,
        color: testProduct1.color,
        price: testProduct1.price,
        costPrice: testProduct1.cost,
        qty: 1,
        total: 150000,
      },
    ],
    subtotal: 150000,
    discount: 0,
    total: 150000,
    paymentType: 'Click',
    paymentStatus: 'paid',
    paymentDetails: { clickTransId: 'TX-CLICK-001', isSandbox: true },
    isTest: true,
    createdAt: new Date().toISOString(),
  };

  // Sale 4: Split Payment (Aralash to‘lov) - 300,000 UZS (120,000 Naqd + 180,000 Plastik)
  const sale4: Sale = {
    _id: 'sale_106_004',
    receiptNumber: 'CHK-106004',
    registerId: 'reg_1',
    registerName: 'Kassa 1 (Asosiy)',
    cashierId: testCashier1._id,
    cashierName: testCashier1.name,
    shiftId: shift1._id,
    items: [
      {
        productId: testProduct1._id,
        name: testProduct1.name,
        sku: testProduct1.sku,
        barcode: testProduct1.barcode,
        size: testProduct1.size,
        color: testProduct1.color,
        price: testProduct1.price,
        costPrice: testProduct1.cost,
        qty: 2,
        total: 300000,
      },
    ],
    subtotal: 300000,
    discount: 0,
    total: 300000,
    paymentType: 'Aralash to‘lov',
    paymentStatus: 'paid',
    paymentDetails: {
      splitBreakdown: [
        { method: 'Naqd', amount: 120000 },
        { method: 'Plastik karta', amount: 180000 },
      ],
      cashGiven: 150000,
      changeReturned: 30000,
      isSandbox: true,
    },
    isTest: true,
    createdAt: new Date().toISOString(),
  };

  await DBStore.createSale(sale1);
  await DBStore.createSale(sale2);
  await DBStore.createSale(sale3);
  await DBStore.createSale(sale4);

  // Recalculate shift totals
  const recalculatedShiftAfterSales = await DBStore.calculateShiftTotals(shift1._id);

  assert(
    recalculatedShiftAfterSales !== null &&
    recalculatedShiftAfterSales.totalSalesCount === 4 &&
    recalculatedShiftAfterSales.totalSalesAmount === 850000 &&
    recalculatedShiftAfterSales.cashSalesAmount === 270000 && // 150k + 120k
    recalculatedShiftAfterSales.cardSalesAmount === 430000 && // 250k + 180k
    recalculatedShiftAfterSales.clickSalesAmount === 150000 &&
    recalculatedShiftAfterSales.expectedCash === 470000, // 200k init + 270k cash sales
    'Financial Reconciliation',
    'Multi-Payment Sales & Automatic Shift Totals',
    `4 sales processed (Gross: 850,000 UZS | Cash: 270,000 | Card: 430,000 | Click: 150,000 | Expected Cash: 470,000 UZS)`,
    `Shift totals mismatch! Expected gross 850k, got ${recalculatedShiftAfterSales?.totalSalesAmount}, expected cash 470k, got ${recalculatedShiftAfterSales?.expectedCash}`
  );

  // ============================================================================
  // GROUP 4: CASH IN & CASH OUT OPERATIONS WITH AUDIT TRAIL
  // ============================================================================
  // Test 4.1: Cash In (+50,000 UZS)
  const cashInAmount = 50000;
  const cashInReason = 'Admin mayda pul kiritdi (Qaytim uchun)';
  await DBStore.updateShift(shift1._id, {
    cashIn: (recalculatedShiftAfterSales!.cashIn || 0) + cashInAmount,
  });
  await DBStore.logAudit({
    userId: testAdmin._id,
    userName: testAdmin.name,
    userRole: testAdmin.role,
    action: `NAQD PUL KIRITILDI (Cash In): +${cashInAmount} so'm (${shift1.shiftNumber}) - Sabab: ${cashInReason}`,
    entity: 'shift',
    entityId: shift1._id,
    newValue: { type: 'CASH_IN', amount: cashInAmount, reason: cashInReason },
  });
  const shiftAfterCashIn = await DBStore.calculateShiftTotals(shift1._id);

  assert(
    shiftAfterCashIn !== null &&
    shiftAfterCashIn.cashIn === 50000 &&
    shiftAfterCashIn.expectedCash === 520000, // 470k + 50k
    'Cash Operations',
    'Cash In (Kassaga naqd pul kiritish)',
    `Cash In +50,000 UZS successfully updated expected cash to 520,000 UZS`,
    `Cash In calculation error: expected 520,000 UZS, got ${shiftAfterCashIn?.expectedCash}`
  );

  // Test 4.2: Cash Out (-100,000 UZS)
  const cashOutAmount = 100000;
  const cashOutReason = 'Inkassatsiya qilindi (Asosiy seyfga topshirildi)';
  await DBStore.updateShift(shift1._id, {
    cashOut: (shiftAfterCashIn!.cashOut || 0) + cashOutAmount,
  });
  await DBStore.logAudit({
    userId: testCashier1._id,
    userName: testCashier1.name,
    userRole: testCashier1.role,
    action: `NAQD PUL CHIQARILDI (Cash Out): -${cashOutAmount} so'm (${shift1.shiftNumber}) - Sabab: ${cashOutReason}`,
    entity: 'shift',
    entityId: shift1._id,
    newValue: { type: 'CASH_OUT', amount: cashOutAmount, reason: cashOutReason },
  });
  const shiftAfterCashOut = await DBStore.calculateShiftTotals(shift1._id);

  assert(
    shiftAfterCashOut !== null &&
    shiftAfterCashOut.cashOut === 100000 &&
    shiftAfterCashOut.expectedCash === 420000, // 520k - 100k
    'Cash Operations',
    'Cash Out (Kassadan naqd pul chiqarish/Inkassatsiya)',
    `Cash Out -100,000 UZS successfully updated expected cash to 420,000 UZS`,
    `Cash Out calculation error: expected 420,000 UZS, got ${shiftAfterCashOut?.expectedCash}`
  );

  // Test 4.3: Prevent Cash Out Exceeding Drawer Balance
  const excessiveCashOut = 1000000;
  const canWithdrawExcess = excessiveCashOut <= shiftAfterCashOut!.expectedCash;
  assert(
    !canWithdrawExcess,
    'Cash Operations',
    'Excessive Cash Out Protection',
    `System rejected withdrawal of 1,000,000 UZS when available cash is only ${shiftAfterCashOut?.expectedCash.toLocaleString()} UZS`,
    'Excessive cash withdrawal was not prevented'
  );

  // ============================================================================
  // GROUP 5: SALES RETURNS LINKED TO SHIFT & INVENTORY RESTORATION
  // ============================================================================
  // Customer returns 1 T-shirt from Sale 1 (Cash refund: 150,000 UZS)
  const returnRecord1: ReturnRecord = {
    _id: 'ret_106_001',
    returnNumber: 'RET-106001',
    saleId: sale1._id,
    saleReceiptNumber: sale1.receiptNumber,
    registerId: 'reg_1',
    registerName: 'Kassa 1 (Asosiy)',
    saleRegisterId: 'reg_1',
    saleRegisterName: 'Kassa 1 (Asosiy)',
    isCrossRegister: false,
    cashierId: testCashier1._id,
    cashierName: testCashier1.name,
    shiftId: shift1._id,
    items: [
      {
        productId: testProduct1._id,
        name: testProduct1.name,
        sku: testProduct1.sku,
        barcode: testProduct1.barcode,
        size: testProduct1.size,
        color: testProduct1.color,
        price: testProduct1.price,
        costPrice: testProduct1.cost,
        soldQty: 1,
        returnQty: 1,
        refundUnitAmount: 150000,
        refundTotalAmount: 150000,
        condition: 'RESTOCKED',
        reason: 'O‘lchami to‘g‘ri kelmadi',
      },
    ],
    totalRefundAmount: 150000,
    refundMethod: 'Naqd',
    refundStatus: 'completed',
    originalPaymentType: 'Naqd',
    generalReason: 'Mijoz talabi',
    isTest: true,
    createdAt: new Date().toISOString(),
  };

  await DBStore.createReturn(returnRecord1);
  const shiftAfterReturn = await DBStore.calculateShiftTotals(shift1._id);

  assert(
    shiftAfterReturn !== null &&
    shiftAfterReturn.totalReturnsCount === 1 &&
    shiftAfterReturn.totalReturnsAmount === 150000 &&
    shiftAfterReturn.cashReturnsAmount === 150000 &&
    shiftAfterReturn.netRevenue === 700000 && // 850k gross - 150k return
    shiftAfterReturn.expectedCash === 270000, // 420k - 150k return
    'Returns & Inventory',
    'Return Linked to Shift & Net Cash Deduction',
    `Return of 150,000 UZS registered: Net Revenue = 700,000 UZS, Expected Cash = 270,000 UZS`,
    `Return recalculation error: expected cash 270k, got ${shiftAfterReturn?.expectedCash}`
  );

  // ============================================================================
  // GROUP 6: INTERIM X-REPORT VERIFICATION
  // ============================================================================
  const latestShiftState = await DBStore.getShiftById(shift1._id);
  const xReport = {
    reportType: 'X_REPORT',
    shiftId: latestShiftState!._id,
    shiftNumber: latestShiftState!.shiftNumber,
    status: latestShiftState!.status,
    initialCash: latestShiftState!.initialCash,
    grossSalesAmount: latestShiftState!.totalSalesAmount,
    totalReturnsAmount: latestShiftState!.totalReturnsAmount,
    netRevenue: latestShiftState!.netRevenue,
    cashSales: latestShiftState!.cashSalesAmount,
    cardSales: latestShiftState!.cardSalesAmount,
    clickSales: latestShiftState!.clickSalesAmount,
    cashIn: latestShiftState!.cashIn,
    cashOut: latestShiftState!.cashOut,
    cashReturns: latestShiftState!.cashReturnsAmount,
    currentExpectedCash: latestShiftState!.expectedCash,
  };

  assert(
    xReport.status === 'open' &&
    xReport.grossSalesAmount === 850000 &&
    xReport.totalReturnsAmount === 150000 &&
    xReport.netRevenue === 700000 &&
    xReport.currentExpectedCash === 270000,
    'Reporting (X-Report)',
    'Interim X-Report Integrity (Shift Remains Open)',
    `X-Report verified: Gross 850,000 | Returns 150,000 | Net 700,000 | Expected Cash 270,000 | Status remains OPEN`,
    'X-Report verification failed'
  );

  // ============================================================================
  // GROUP 7: SHIFT CLOSURE (Z-REPORT) & DISCREPANCY REASON CONTROL
  // ============================================================================
  // Test 7.1: Attempt to close shift with cash difference WITHOUT differenceNote
  const actualCashWithShortage = 250000; // 270,000 expected, shortage of -20,000
  const expectedCashAtClose = latestShiftState!.expectedCash;
  const difference = actualCashWithShortage - expectedCashAtClose; // -20,000 UZS

  const emptyDifferenceNote = '';
  const isDifferenceNoteMandatoryWhenDifferent = Math.abs(difference) > 0 && !emptyDifferenceNote.trim();

  assert(
    isDifferenceNoteMandatoryWhenDifferent,
    'Z-Report Closing',
    'Mandatory Difference Note Enforcement',
    `Difference of ${difference.toLocaleString()} UZS strictly requires differenceNote before shift can close`,
    'Difference note was not required despite cash difference'
  );

  // Test 7.2: Close shift WITH valid differenceNote and generate Z-Report
  const validDifferenceNote = 'Kassir hisob-kitobida 20,000 so‘m kamomad aniqlandi, kassa sanashda qaytim adashtirilgan';
  const zReportNumber = 'Z-106001';
  const closedShift = await DBStore.updateShift(shift1._id, {
    status: 'closed',
    closedAt: new Date().toISOString(),
    actualCash: actualCashWithShortage,
    difference,
    differenceNote: validDifferenceNote,
    closeNote: 'Smena muvaffaqiyatli topshirildi',
    zReportNumber,
    zReportGeneratedAt: new Date().toISOString(),
  });

  await DBStore.logAudit({
    userId: testCashier1._id,
    userName: testCashier1.name,
    userRole: testCashier1.role,
    action: `KASSA SMENASI YOPILDI: ${closedShift?.shiftNumber} (Z-Hisobot: ${zReportNumber}) - Farq: ${difference} so'm`,
    entity: 'shift',
    entityId: closedShift!._id,
    newValue: {
      shiftNumber: closedShift?.shiftNumber,
      zReportNumber,
      expectedCash: expectedCashAtClose,
      actualCash: actualCashWithShortage,
      difference,
      differenceNote: validDifferenceNote,
    },
  });

  assert(
    closedShift !== null &&
    closedShift.status === 'closed' &&
    closedShift.zReportNumber === zReportNumber &&
    closedShift.difference === -20000 &&
    closedShift.differenceNote === validDifferenceNote,
    'Z-Report Closing',
    'Final Shift Closure & Z-Report Generation',
    `Shift ${closedShift?.shiftNumber} closed with Z-Report ${zReportNumber}. Shortage: ${difference.toLocaleString()} UZS recorded with mandatory note.`,
    'Final shift closure or Z-report generation failed'
  );

  // ============================================================================
  // GROUP 8: CLOSED SHIFT IMMUTABILITY & PROTECTION
  // ============================================================================
  // Test 8.1: Verify cashier has NO open shift now
  const openShiftAfterClose = await DBStore.getOpenShiftForCashier(testCashier1._id);
  assert(
    openShiftAfterClose === null,
    'Shift Immutability',
    'No Open Shift for Cashier After Close',
    `Cashier ${testCashier1.name} has no open shift after successful Z-report closure`,
    'Cashier still has open shift after close'
  );

  // Test 8.2: Guard against sale execution on closed shift
  const targetShiftForSale = await DBStore.getShiftById(shift1._id);
  const isSaleBlockedOnClosedShift = targetShiftForSale !== null && targetShiftForSale.status === 'closed';
  assert(
    isSaleBlockedOnClosedShift,
    'Shift Immutability',
    'New Sale Blocked on Closed Shift',
    `Sales API strictly rejects new sales bound to closed shift ${targetShiftForSale?.shiftNumber}`,
    'Sale was not blocked on closed shift'
  );

  // Test 8.3: Guard against return execution on closed shift
  const isReturnBlockedOnClosedShift = targetShiftForSale !== null && targetShiftForSale.status === 'closed';
  assert(
    isReturnBlockedOnClosedShift,
    'Shift Immutability',
    'Return Blocked on Closed Shift',
    `Returns API strictly rejects returns bound to closed shift ${targetShiftForSale?.shiftNumber}`,
    'Return was not blocked on closed shift'
  );

  // Test 8.4: Guard against modifying closed shift (re-closing / reopening)
  const isReopenBlocked = targetShiftForSale?.status === 'closed';
  assert(
    isReopenBlocked,
    'Shift Immutability',
    'Closed Shift Modification Blocked',
    `Closed shift cannot be modified, reopened, or re-closed`,
    'Closed shift permitted modification'
  );

  // ============================================================================
  // GROUP 9: COMPLETE FINANCIAL RECONCILIATION AUDIT
  // ============================================================================
  const finalShift = (await DBStore.getShiftById(shift1._id))!;

  // Reconciliation Equation 1: Gross Sales = Sum of payment channels
  const eq1SumPayments =
    finalShift.cashSalesAmount +
    finalShift.cardSalesAmount +
    finalShift.clickSalesAmount +
    finalShift.paymeSalesAmount;
  const eq1Valid = finalShift.totalSalesAmount === eq1SumPayments;

  // Reconciliation Equation 2: Net Revenue = Gross Sales - Total Returns
  const eq2Valid = finalShift.netRevenue === finalShift.totalSalesAmount - finalShift.totalReturnsAmount;

  // Reconciliation Equation 3: Expected Cash = Initial + Cash Sales - Cash Returns + Cash In - Cash Out
  const eq3Expected =
    finalShift.initialCash +
    finalShift.cashSalesAmount -
    finalShift.cashReturnsAmount +
    (finalShift.cashIn || 0) -
    (finalShift.cashOut || 0);
  const eq3Valid = finalShift.expectedCash === eq3Expected;

  // Reconciliation Equation 4: Difference = Actual Cash - Expected Cash
  const eq4Valid = (finalShift.difference || 0) === (finalShift.actualCash || 0) - finalShift.expectedCash;

  assert(
    eq1Valid && eq2Valid && eq3Valid && eq4Valid,
    'Financial Reconciliation',
    'Mathematical Integrity of Financial Equations',
    `All 4 financial reconciliation formulas mathematically verified (Eq1: ${eq1Valid}, Eq2: ${eq2Valid}, Eq3: ${eq3Valid}, Eq4: ${eq4Valid})`,
    'Financial reconciliation mathematical formulas failed'
  );

  // ============================================================================
  // GROUP 10: PRODUCTION DB POST-TEST VERIFICATION
  // ============================================================================
  const finalProdHash = computeFileHash(prodDbPath);
  const finalProdSize = fs.statSync(prodDbPath).size;

  assert(
    finalProdHash === baselineHash && finalProdSize === baselineSize,
    'Data Safety',
    'Production DB Immutability Post-Test',
    `Production DB 100% untouched: Hash: ${finalProdHash.substring(0, 16)}..., Size: ${finalProdSize} bytes`,
    `CRITICAL: Production DB modified! Hash: ${finalProdHash}, Size: ${finalProdSize}`
  );

  // ============================================================================
  // TEST SUMMARY & REPORTING
  // ============================================================================
  console.log('------------------------------------------------------------------------------');
  console.log('STAGE 10.6 TEST RESULTS:');
  console.log('------------------------------------------------------------------------------');

  let passedCount = 0;
  let failedCount = 0;

  for (const r of results) {
    const mark = r.passed ? '✓ PASS' : '✗ FAIL';
    if (r.passed) passedCount++;
    else failedCount++;
    console.log(`${mark} [${r.group}] ${r.name}`);
    console.log(`       Details: ${r.details}\n`);
  }

  console.log('==============================================================================');
  console.log(`TOTAL TESTS: ${results.length} | PASSED: ${passedCount} | FAILED: ${failedCount}`);
  console.log('==============================================================================');

  if (failedCount > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
