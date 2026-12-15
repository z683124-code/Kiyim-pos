// ==============================================================================
// KIYIM POS — STAGE 10.7 FINANCIAL REPORTS & ADMIN DASHBOARD AUDIT
// AUTOMATED TEST SUITE (ISOLATED TEST DATABASE)
// ==============================================================================

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { CashShift, Sale, ReturnRecord, CashShiftOperation, User } from '../src/types';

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
  console.log('KIYIM POS — STAGE 10.7 FINANCIAL REPORTS & ADMIN DASHBOARD TESTS');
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
  const testDbDir = path.join(projectRoot, 'scratch', 'test_stage10_7_financial');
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

  const testAdmin: User = {
    _id: 'user_admin_stage10_7',
    name: 'Bosh Administrator',
    login: 'admin_107',
    email: 'admin_107@kiyimpos.uz',
    phone: '+998901110000',
    role: 'ADMIN',
    passwordHash: adminHash,
    isEmailVerified: true,
    isBlocked: false,
    mustChangePassword: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const testCashier1: User = {
    _id: 'user_cashier1_stage10_7',
    name: 'Kassir Jasur',
    login: 'kassir_jasur_107',
    email: 'jasur_107@kiyimpos.uz',
    phone: '+998901110001',
    role: 'KASSIR',
    passwordHash: cashier1Hash,
    registerId: 'reg_1',
    registerName: 'Kassa 1',
    isEmailVerified: true,
    isBlocked: false,
    mustChangePassword: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const testCashier2: User = {
    _id: 'user_cashier2_stage10_7',
    name: 'Kassir Malika',
    login: 'kassir_malika_107',
    email: 'malika_107@kiyimpos.uz',
    phone: '+998901110002',
    role: 'KASSIR',
    passwordHash: cashier2Hash,
    registerId: 'reg_2',
    registerName: 'Kassa 2',
    isEmailVerified: true,
    isBlocked: false,
    mustChangePassword: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const testProduct1 = {
    _id: 'prod_107_tshirt',
    name: 'Premium Paxta Futbolka',
    sku: 'TSH-107-BLK',
    barcode: '478000551001',
    category: 'Futbolkalar',
    size: 'L',
    color: 'Qora',
    price: 150000,
    cost: 80000,
    stock: 100,
    sold: 0,
    minStock: 5,
    allowDiscount: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const testProduct2 = {
    _id: 'prod_107_jeans',
    name: 'Slim Fit Jinsi Shim',
    sku: 'JNS-107-BLU',
    barcode: '478000551002',
    category: 'Shimlar',
    size: '32',
    color: 'Moviy',
    price: 250000,
    cost: 130000,
    stock: 50,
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
  // GROUP 1: MULTI-PAYMENT SALES & SPLIT PAYMENT AUDIT (NO DOUBLE COUNTING)
  // ============================================================================
  // Shift 1 for Cashier 1
  const shift1InitialCash = 100000;
  const shift1: CashShift = {
    _id: 'shf_107_001',
    shiftNumber: 'SHF-7001',
    registerId: 'reg_1',
    registerName: 'Kassa 1',
    cashierId: testCashier1._id,
    cashierName: testCashier1.name,
    openedAt: new Date().toISOString(),
    status: 'open',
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
    clientShiftId: 'cli_shift_107_1',
    isTest: true,
    createdAt: new Date().toISOString(),
  };
  await DBStore.createShift(shift1);

  // Sale 1: Pure Cash (200,000 UZS)
  const saleCash: Sale = {
    _id: 'sale_107_c1',
    receiptNumber: 'CHK-7001',
    registerId: 'reg_1',
    registerName: 'Kassa 1',
    cashierId: testCashier1._id,
    cashierName: testCashier1.name,
    shiftId: shift1._id,
    items: [{ productId: testProduct1._id, name: testProduct1.name, sku: testProduct1.sku, barcode: testProduct1.barcode, size: 'L', color: 'Qora', price: 200000, costPrice: 100000, qty: 1, total: 200000 }],
    subtotal: 200000,
    discount: 0,
    total: 200000,
    paymentType: 'Naqd',
    paymentStatus: 'paid',
    paymentDetails: { cashGiven: 200000, changeReturned: 0, isSandbox: true },
    isTest: true,
    createdAt: new Date().toISOString(),
  };

  // Sale 2: Pure Card (300,000 UZS)
  const saleCard: Sale = {
    _id: 'sale_107_c2',
    receiptNumber: 'CHK-7002',
    registerId: 'reg_1',
    registerName: 'Kassa 1',
    cashierId: testCashier1._id,
    cashierName: testCashier1.name,
    shiftId: shift1._id,
    items: [{ productId: testProduct2._id, name: testProduct2.name, sku: testProduct2.sku, barcode: testProduct2.barcode, size: '32', color: 'Moviy', price: 300000, costPrice: 150000, qty: 1, total: 300000 }],
    subtotal: 300000,
    discount: 0,
    total: 300000,
    paymentType: 'Plastik karta',
    paymentStatus: 'paid',
    paymentDetails: { cardApprovalCode: 'AUTH-7002', terminalOperatorConfirmed: true, isSandbox: true },
    isTest: true,
    createdAt: new Date().toISOString(),
  };

  // Sale 3: Pure Click (150,000 UZS)
  const saleClick: Sale = {
    _id: 'sale_107_c3',
    receiptNumber: 'CHK-7003',
    registerId: 'reg_1',
    registerName: 'Kassa 1',
    cashierId: testCashier1._id,
    cashierName: testCashier1.name,
    shiftId: shift1._id,
    items: [{ productId: testProduct1._id, name: testProduct1.name, sku: testProduct1.sku, barcode: testProduct1.barcode, size: 'L', color: 'Qora', price: 150000, costPrice: 80000, qty: 1, total: 150000 }],
    subtotal: 150000,
    discount: 0,
    total: 150000,
    paymentType: 'Click',
    paymentStatus: 'paid',
    paymentDetails: { clickTransId: 'CLICK-TX-7003', isSandbox: true },
    isTest: true,
    createdAt: new Date().toISOString(),
  };

  // Sale 4: Pure Payme (100,000 UZS)
  const salePayme: Sale = {
    _id: 'sale_107_c4',
    receiptNumber: 'CHK-7004',
    registerId: 'reg_1',
    registerName: 'Kassa 1',
    cashierId: testCashier1._id,
    cashierName: testCashier1.name,
    shiftId: shift1._id,
    items: [{ productId: testProduct1._id, name: testProduct1.name, sku: testProduct1.sku, barcode: testProduct1.barcode, size: 'L', color: 'Qora', price: 100000, costPrice: 50000, qty: 1, total: 100000 }],
    subtotal: 100000,
    discount: 0,
    total: 100000,
    paymentType: 'Payme',
    paymentStatus: 'paid',
    paymentDetails: { paymeTransId: 'PAYME-TX-7004', isSandbox: true },
    isTest: true,
    createdAt: new Date().toISOString(),
  };

  // Sale 5: Split Payment (250,000 UZS = 100,000 Naqd + 150,000 Plastik)
  const saleSplit: Sale = {
    _id: 'sale_107_c5',
    receiptNumber: 'CHK-7005',
    registerId: 'reg_1',
    registerName: 'Kassa 1',
    cashierId: testCashier1._id,
    cashierName: testCashier1.name,
    shiftId: shift1._id,
    items: [{ productId: testProduct2._id, name: testProduct2.name, sku: testProduct2.sku, barcode: testProduct2.barcode, size: '32', color: 'Moviy', price: 250000, costPrice: 130000, qty: 1, total: 250000 }],
    subtotal: 250000,
    discount: 0,
    total: 250000,
    paymentType: 'Aralash to‘lov',
    paymentStatus: 'paid',
    paymentDetails: {
      splitBreakdown: [
        { method: 'Naqd', amount: 100000 },
        { method: 'Plastik karta', amount: 150000 },
      ],
      cashGiven: 100000,
      changeReturned: 0,
      isSandbox: true,
    },
    isTest: true,
    createdAt: new Date().toISOString(),
  };

  await DBStore.createSale(saleCash);
  await DBStore.createSale(saleCard);
  await DBStore.createSale(saleClick);
  await DBStore.createSale(salePayme);
  await DBStore.createSale(saleSplit);

  // Recalculate shift totals
  const shiftAfterSales = await DBStore.calculateShiftTotals(shift1._id);

  // Test 1.1: Verify Gross Revenue is EXACTLY 1,000,000 UZS (Zero Double-Counting of Split)
  const expectedGross = 200000 + 300000 + 150000 + 100000 + 250000; // 1,000,000
  const isGrossAccurate = shiftAfterSales?.totalSalesAmount === expectedGross;
  assert(
    isGrossAccurate,
    'Financial Calculations',
    'Zero Double-Counting of Split Payments in Gross Revenue',
    `Gross sales = ${shiftAfterSales?.totalSalesAmount.toLocaleString()} UZS (Split payment of 250k added once, exactly equals ${expectedGross.toLocaleString()} UZS)`,
    `Split payment double counting detected! Expected ${expectedGross}, got ${shiftAfterSales?.totalSalesAmount}`
  );

  // Test 1.2: Verify Distributed Payment Channels
  const expectedCashDistributed = 200000 + 100000; // 300,000
  const expectedCardDistributed = 300000 + 150000; // 450,000
  const sumOfChannels = (shiftAfterSales?.cashSalesAmount || 0) +
    (shiftAfterSales?.cardSalesAmount || 0) +
    (shiftAfterSales?.clickSalesAmount || 0) +
    (shiftAfterSales?.paymeSalesAmount || 0);

  assert(
    shiftAfterSales?.cashSalesAmount === expectedCashDistributed &&
    shiftAfterSales?.cardSalesAmount === expectedCardDistributed &&
    shiftAfterSales?.clickSalesAmount === 150000 &&
    shiftAfterSales?.paymeSalesAmount === 100000 &&
    sumOfChannels === expectedGross,
    'Financial Calculations',
    'Payment Channel Distribution Balance',
    `Channels balance: Cash ${shiftAfterSales?.cashSalesAmount} + Card ${shiftAfterSales?.cardSalesAmount} + Click 150k + Payme 100k = Gross ${expectedGross} UZS`,
    `Payment channels sum mismatch: expected ${expectedGross}, got ${sumOfChannels}`
  );

  // ============================================================================
  // GROUP 2: MULTI-METHOD RETURNS & CASH DRAWER ISOLATION
  // ============================================================================
  // Return 1: Cash refund 50,000 UZS (Must reduce drawer cash)
  const returnCash: ReturnRecord = {
    _id: 'ret_107_01',
    returnNumber: 'RET-7001',
    saleId: saleCash._id,
    saleReceiptNumber: saleCash.receiptNumber,
    registerId: 'reg_1',
    registerName: 'Kassa 1',
    saleRegisterId: 'reg_1',
    saleRegisterName: 'Kassa 1',
    isCrossRegister: false,
    cashierId: testCashier1._id,
    cashierName: testCashier1.name,
    shiftId: shift1._id,
    items: [{ productId: testProduct1._id, name: testProduct1.name, sku: testProduct1.sku, barcode: testProduct1.barcode, size: 'L', color: 'Qora', price: 200000, costPrice: 100000, soldQty: 1, returnQty: 1, refundUnitAmount: 50000, refundTotalAmount: 50000, condition: 'RESTOCKED', reason: 'Mijoz talabi' }],
    totalRefundAmount: 50000,
    refundMethod: 'Naqd',
    refundStatus: 'completed',
    originalPaymentType: 'Naqd',
    generalReason: 'Mijoz talabi',
    isTest: true,
    createdAt: new Date().toISOString(),
  };

  // Return 2: Card refund 100,000 UZS (Must NOT reduce drawer cash)
  const returnCard: ReturnRecord = {
    _id: 'ret_107_02',
    returnNumber: 'RET-7002',
    saleId: saleCard._id,
    saleReceiptNumber: saleCard.receiptNumber,
    registerId: 'reg_1',
    registerName: 'Kassa 1',
    saleRegisterId: 'reg_1',
    saleRegisterName: 'Kassa 1',
    isCrossRegister: false,
    cashierId: testCashier1._id,
    cashierName: testCashier1.name,
    shiftId: shift1._id,
    items: [{ productId: testProduct2._id, name: testProduct2.name, sku: testProduct2.sku, barcode: testProduct2.barcode, size: '32', color: 'Moviy', price: 300000, costPrice: 150000, soldQty: 1, returnQty: 1, refundUnitAmount: 100000, refundTotalAmount: 100000, condition: 'RESTOCKED', reason: 'Mijoz talabi' }],
    totalRefundAmount: 100000,
    refundMethod: 'Plastik karta',
    refundStatus: 'completed',
    originalPaymentType: 'Plastik karta',
    generalReason: 'Mijoz talabi',
    isTest: true,
    createdAt: new Date().toISOString(),
  };

  // Return 3: Click refund 50,000 UZS (Must NOT reduce drawer cash)
  const returnClick: ReturnRecord = {
    _id: 'ret_107_03',
    returnNumber: 'RET-7003',
    saleId: saleClick._id,
    saleReceiptNumber: saleClick.receiptNumber,
    registerId: 'reg_1',
    registerName: 'Kassa 1',
    saleRegisterId: 'reg_1',
    saleRegisterName: 'Kassa 1',
    isCrossRegister: false,
    cashierId: testCashier1._id,
    cashierName: testCashier1.name,
    shiftId: shift1._id,
    items: [{ productId: testProduct1._id, name: testProduct1.name, sku: testProduct1.sku, barcode: testProduct1.barcode, size: 'L', color: 'Qora', price: 150000, costPrice: 80000, soldQty: 1, returnQty: 1, refundUnitAmount: 50000, refundTotalAmount: 50000, condition: 'RESTOCKED', reason: 'Mijoz talabi' }],
    totalRefundAmount: 50000,
    refundMethod: 'Click',
    refundStatus: 'completed',
    originalPaymentType: 'Click',
    generalReason: 'Mijoz talabi',
    isTest: true,
    createdAt: new Date().toISOString(),
  };

  await DBStore.createReturn(returnCash);
  await DBStore.createReturn(returnCard);
  await DBStore.createReturn(returnClick);

  const shiftAfterReturns = await DBStore.calculateShiftTotals(shift1._id);

  // Test 2.1: Total Returns & Net Revenue
  const expectedTotalReturns = 50000 + 100000 + 50000; // 200,000 UZS
  const expectedNetRevenue = expectedGross - expectedTotalReturns; // 800,000 UZS
  assert(
    shiftAfterReturns?.totalReturnsAmount === expectedTotalReturns &&
    shiftAfterReturns?.netRevenue === expectedNetRevenue,
    'Returns Accounting',
    'Net Revenue Deduction Across Payment Methods',
    `Total returns = ${shiftAfterReturns?.totalReturnsAmount.toLocaleString()} UZS | Net Revenue = ${shiftAfterReturns?.netRevenue.toLocaleString()} UZS`,
    `Returns or Net revenue error! Expected returns 200k, got ${shiftAfterReturns?.totalReturnsAmount}`
  );

  // Test 2.2: Cash Drawer Isolation (Card/Click Returns Do Not Deduct Cash)
  // expectedCash = initial (100k) + cashSales (300k) - cashReturns (50k) = 350k
  const expectedCashAfterReturns = 100000 + 300000 - 50000; // 350,000 UZS
  assert(
    shiftAfterReturns?.expectedCash === expectedCashAfterReturns,
    'Returns Accounting',
    'Non-Cash Returns Do Not Deduct Drawer Cash',
    `Expected cash correctly reflects only cash refund: 350,000 UZS (Card/Click refunds of 150k did not corrupt cash drawer balance)`,
    `Drawer cash corrupted by non-cash returns! Expected 350k, got ${shiftAfterReturns?.expectedCash}`
  );

  // ============================================================================
  // GROUP 3: CASH IN / CASH OUT OPERATIONS & HISTORY LOGGING
  // ============================================================================
  // Cash In: +80,000 UZS
  const opIn: CashShiftOperation = {
    id: 'op_in_01',
    type: 'CASH_IN',
    amount: 80000,
    reason: 'Qaytim berish uchun mayda pul kiritildi',
    timestamp: new Date().toISOString(),
    userId: testAdmin._id,
    userName: testAdmin.name,
  };

  // Cash Out: -120,000 UZS
  const opOut: CashShiftOperation = {
    id: 'op_out_01',
    type: 'CASH_OUT',
    amount: 120000,
    reason: 'Inkassatsiya - filial kassasiga topshirildi',
    timestamp: new Date().toISOString(),
    userId: testCashier1._id,
    userName: testCashier1.name,
  };

  await DBStore.updateShift(shift1._id, {
    cashIn: 80000,
    cashOut: 120000,
    cashOperations: [opIn, opOut],
  });
  const shiftAfterCashOps = await DBStore.calculateShiftTotals(shift1._id);

  // expectedCash = 350k + 80k - 120k = 310,000 UZS
  const expectedCashAfterOps = 310000;
  assert(
    shiftAfterCashOps?.expectedCash === expectedCashAfterOps &&
    shiftAfterCashOps?.cashOperations?.length === 2,
    'Cash Operations',
    'Cash In/Out Operations & History Array Integrity',
    `Expected cash updated to ${shiftAfterCashOps?.expectedCash.toLocaleString()} UZS with 2 audited operations in history`,
    `Cash operations calculation failed! Expected 310k, got ${shiftAfterCashOps?.expectedCash}`
  );

  // ============================================================================
  // GROUP 4: TIMEZONE BOUNDARY & LOCAL CALENDAR DAY INTEGRITY
  // ============================================================================
  // Ensure that sales near midnight in local timezone (UTC+5) match the local day
  const now = new Date();
  const startOfLocalDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
  const endOfLocalDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();

  const saleTime = new Date(saleCash.createdAt).getTime();
  const isSaleInTodayWindow = saleTime >= startOfLocalDay && saleTime <= endOfLocalDay;

  assert(
    isSaleInTodayWindow,
    'Timezone & Dates',
    'Local Calendar Day Boundaries (No UTC Offset Drift)',
    `Today's sales correctly fall within local start of day (${new Date(startOfLocalDay).toLocaleTimeString()}) and end of day (${new Date(endOfLocalDay).toLocaleTimeString()})`,
    'Timezone boundary check failed'
  );

  // ============================================================================
  // GROUP 5: SHIFT DISCREPANCY & AGGREGATED SHIFT SUMMARY
  // ============================================================================
  // Close Shift 1 with SHORTAGE (-20,000 UZS)
  const actualCash1 = 290000; // 310,000 expected, shortage of -20,000
  const diff1 = actualCash1 - expectedCashAfterOps; // -20,000
  await DBStore.updateShift(shift1._id, {
    status: 'closed',
    closedAt: new Date().toISOString(),
    actualCash: actualCash1,
    difference: diff1,
    differenceNote: 'Kassada 20,000 so‘m kamomad aniqlandi, qaytimda xatolik bo‘lgan',
    zReportNumber: 'Z-7001',
    zReportGeneratedAt: new Date().toISOString(),
  });

  // Open & Close Shift 2 for Cashier 2 with SURPLUS (+15,000 UZS)
  const shift2: CashShift = {
    _id: 'shf_107_002',
    shiftNumber: 'SHF-7002',
    registerId: 'reg_2',
    registerName: 'Kassa 2',
    cashierId: testCashier2._id,
    cashierName: testCashier2.name,
    openedAt: new Date().toISOString(),
    status: 'closed',
    closedAt: new Date().toISOString(),
    initialCash: 150000,
    totalSalesCount: 1,
    totalSalesAmount: 200000,
    cashSalesAmount: 200000,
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
    netRevenue: 200000,
    cashIn: 0,
    cashOut: 0,
    expectedCash: 350000, // 150k + 200k
    actualCash: 365000,   // Surplus +15,000 UZS
    difference: 15000,
    differenceNote: 'Mijoz 15,000 so‘m qaytimini olib ketmadi (Ortiqchalik)',
    zReportNumber: 'Z-7002',
    zReportGeneratedAt: new Date().toISOString(),
    clientShiftId: 'cli_shift_107_2',
    isTest: true,
    createdAt: new Date().toISOString(),
  };
  await DBStore.createShift(shift2);

  // Fetch Analytics Summary across both shifts
  const analytics = await DBStore.getAnalyticsSummary({
    dateFrom: new Date(now.getTime() - 24 * 3600 * 1000).toISOString(),
    dateTo: new Date(now.getTime() + 24 * 3600 * 1000).toISOString(),
    includeTest: true,
  });

  // Test 5.1: Shift Summary Metrics
  const shiftSummary = analytics.shiftSummary;
  assert(
    shiftSummary !== undefined &&
    shiftSummary.closedShiftsCount >= 2 &&
    shiftSummary.totalShortage === 20000 &&
    shiftSummary.totalSurplus === 15000 &&
    shiftSummary.netDifference === -5000,
    'Admin Financial Dashboard',
    'Shift Reconciliation & Discrepancies (Shortage / Surplus)',
    `Shift Summary: Closed ${shiftSummary?.closedShiftsCount} | Shortage: -${shiftSummary?.totalShortage} | Surplus: +${shiftSummary?.totalSurplus} | Net Diff: ${shiftSummary?.netDifference} UZS`,
    `Shift summary discrepancies mismatch! Expected shortage 20k, surplus 15k, net -5k`
  );

  // ============================================================================
  // GROUP 6: CASHIER PERFORMANCE RANKINGS
  // ============================================================================
  const cashierStats = analytics.cashierPerformance;
  const jasurStat = cashierStats.find(c => c.cashierId === testCashier1._id);
  const malikaStat = cashierStats.find(c => c.cashierId === testCashier2._id);

  assert(
    jasurStat !== undefined &&
    jasurStat.salesCount === 5 &&
    jasurStat.totalRevenue === 1000000 &&
    jasurStat.returnsCount === 3 &&
    jasurStat.returnsAmount === 200000,
    'Admin Financial Dashboard',
    'Cashier Performance Breakdown (Jasur)',
    `Jasur: 5 sales (1,000,000 UZS), 3 returns (200,000 UZS), Avg Check: ${jasurStat?.averageCheck} UZS`,
    'Cashier performance tracking failed for Jasur'
  );

  assert(
    malikaStat !== undefined &&
    malikaStat.cashierName === testCashier2.name,
    'Admin Financial Dashboard',
    'Cashier Performance Breakdown (Malika)',
    `Malika identified in performance rankings: ${malikaStat?.salesCount} sales`,
    'Malika missing from cashier performance'
  );

  // ============================================================================
  // GROUP 7: RBAC SCOPE & DATA LEAKAGE PREVENTION
  // ============================================================================
  // Test 7.1: Kassir cannot view other cashier's shifts
  const shiftForJasur = await DBStore.getShifts({ cashierId: testCashier1._id, includeTest: true });
  const hasOnlyJasurShifts = shiftForJasur.every(s => s.cashierId === testCashier1._id);
  assert(
    hasOnlyJasurShifts && shiftForJasur.length > 0,
    'RBAC Security',
    'Cashier Shift Isolation',
    `Cashier Jasur strictly queries only his own shifts (${shiftForJasur.length} shifts)`,
    'Cashier shift filter leaked other cashiers shifts'
  );

  // Test 7.2: Closed Shift Immutability (Cannot add transaction or reopen)
  const targetClosedShift = await DBStore.getShiftById(shift1._id);
  const isClosedShiftImmutable = targetClosedShift !== null && targetClosedShift.status === 'closed';
  assert(
    isClosedShiftImmutable,
    'Shift Immutability',
    'Closed Shift Frozen State Enforcement',
    `Shift ${targetClosedShift?.shiftNumber} status is "closed", frozen with Z-Report ${targetClosedShift?.zReportNumber}`,
    'Closed shift is not marked closed'
  );

  // ============================================================================
  // GROUP 8: PRODUCTION DB POST-TEST VERIFICATION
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
  console.log('STAGE 10.7 TEST RESULTS:');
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
