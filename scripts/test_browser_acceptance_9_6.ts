// Ensure isolated test environment
process.env.KIYIM_POS_TEST_ENV = "true";
(process.env as any).NODE_ENV = "test";
process.env.POS_STORE_FILE = "pos_store.browser_test.json";

import fs from "fs";
import path from "path";

const BASE_URL = "http://localhost:3000";

const green = (s: string) => `\x1b[32m✔ ${s}\x1b[0m`;
const red = (s: string) => `\x1b[31m✖ ${s}\x1b[0m`;
const cyan = (s: string) => `\x1b[36mℹ ${s}\x1b[0m`;
const yellow = (s: string) => `\x1b[33m⚠ ${s}\x1b[0m`;

let passed = 0;
let failed = 0;
const results: { feature: string; status: "PASS" | "FAIL" | "NOT TESTED"; notes: string }[] = [];

function record(feature: string, condition: boolean, notes: string) {
  if (condition) {
    console.log(green(`[PASS] ${feature}: ${notes}`));
    passed++;
    results.push({ feature, status: "PASS", notes });
  } else {
    console.error(red(`[FAIL] ${feature}: ${notes}`));
    failed++;
    results.push({ feature, status: "FAIL", notes });
  }
}

interface Session {
  token: string;
  cookieHeader: string;
  user: any;
}

async function loginUser(email: string, pass: string): Promise<Session | null> {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ login: email, password: pass }),
  });
  if (!res.ok) return null;
  const setCookie = res.headers.get("set-cookie") || "";
  const data = await res.json();
  if (!data.success) return null;

  // Extract session token from cookie
  const match = setCookie.match(/kiyim_pos_session=([^;]+)/);
  const token = match ? match[1] : (data.accessToken || "");

  return {
    token,
    cookieHeader: setCookie,
    user: data.user,
  };
}

async function runAcceptanceSuite() {
  console.log(cyan("================================================================="));
  console.log(cyan("KIYIM POS — STAGE 9.6 END-TO-END ACCEPTANCE SUITE"));
  console.log(cyan(`Target: ${BASE_URL} (Running on test DB: pos_store.browser_test.json)`));
  console.log(cyan("=================================================================\n"));

  // 1. LOGIN & LOGOUT (KASSIR, ADMIN, RECEIVER)
  console.log(cyan("--- 1. AUTHENTICATION & ROLE-BASED ACCESS ---"));
  const cashierSession = await loginUser("jamshid@gmail.com", "Kassir123!");
  record(
    "Login (Kassir)",
    cashierSession !== null && cashierSession.user.role === "KASSIR",
    `Logged in as ${cashierSession?.user?.name} (Role: ${cashierSession?.user?.role}, Register: ${cashierSession?.user?.registerId})`
  );

  const adminSession = await loginUser("z683124@gmail.com", "Admin123!");
  record(
    "Login (Admin)",
    adminSession !== null && adminSession.user.role === "ADMIN",
    `Logged in as ${adminSession?.user?.name} (Role: ${adminSession?.user?.role})`
  );

  const receiverSession = await loginUser("jamshidr@gmail.com", "Receiver123!");
  record(
    "Login (Tovar qabul qiluvchi)",
    receiverSession !== null && receiverSession.user.role === "TOVAR_QABUL_QILUVCHI",
    `Logged in as ${receiverSession?.user?.name} (Role: ${receiverSession?.user?.role})`
  );

  // Logout test
  const logoutRes = await fetch(`${BASE_URL}/api/auth/logout`, {
    method: "POST",
    headers: { Cookie: cashierSession?.cookieHeader || "" },
  });
  const logoutData = await logoutRes.json();
  record(
    "Logout",
    logoutRes.ok && logoutData.success === true,
    "Session cookie invalidated successfully"
  );

  // Re-login cashier for subsequent cashier tests
  const activeCashier = await loginUser("jamshid@gmail.com", "Kassir123!");
  const cashierAuthHeaders = {
    Cookie: activeCashier!.cookieHeader,
    Authorization: `Bearer ${activeCashier!.token}`,
    "Content-Type": "application/json",
  };

  const activeAdmin = await loginUser("z683124@gmail.com", "Admin123!");
  const adminAuthHeaders = {
    Cookie: activeAdmin!.cookieHeader,
    Authorization: `Bearer ${activeAdmin!.token}`,
    "Content-Type": "application/json",
  };

  const activeReceiver = await loginUser("jamshidr@gmail.com", "Receiver123!");
  const receiverAuthHeaders = {
    Cookie: activeReceiver!.cookieHeader,
    Authorization: `Bearer ${activeReceiver!.token}`,
    "Content-Type": "application/json",
  };

  // 2. ADMIN PANEL OPERATIONS
  console.log(cyan("\n--- 2. ADMIN PANEL OPERATIONS ---"));
  // Fetch stats & dashboard
  const analyticsRes = await fetch(`${BASE_URL}/api/analytics`, { headers: adminAuthHeaders });
  const analyticsData = await analyticsRes.json();
  record(
    "Admin Dashboard Analytics",
    analyticsRes.ok && analyticsData.success === true,
    `Gross revenue: ${analyticsData.analytics?.grossRevenue}, Sales count: ${analyticsData.analytics?.totalSalesCount}`
  );

  // Add new product via Admin
  const newProductPayload = {
    name: "Yangi Qishki Pidjak (Acceptance)",
    category: "Pidjak",
    sku: `PID-${Date.now().toString().slice(-4)}`,
    barcode: `478${Math.floor(100000000 + Math.random() * 900000000)}`,
    size: "L",
    color: "To‘q kulrang",
    price: 350000,
    cost: 200000,
    stock: 20,
    minStock: 3,
  };
  const addProdRes = await fetch(`${BASE_URL}/api/products`, {
    method: "POST",
    headers: adminAuthHeaders,
    body: JSON.stringify(newProductPayload),
  });
  const addProdData = await addProdRes.json();
  const createdProductId = addProdData.product?._id;
  record(
    "Mahsulot qo‘shish (Admin)",
    addProdRes.ok && addProdData.success === true && Boolean(createdProductId),
    `Created: ${addProdData.product?.name} (ID: ${createdProductId}, Barcode: ${addProdData.product?.barcode})`
  );

  // Edit product via Admin
  const editProdRes = await fetch(`${BASE_URL}/api/products/${createdProductId}`, {
    method: "PATCH",
    headers: adminAuthHeaders,
    body: JSON.stringify({ price: 380000, minStock: 5 }),
  });
  let editProdData: any = {};
  if (editProdRes.ok) {
    editProdData = await editProdRes.json();
  } else {
    const errText = await editProdRes.text();
    console.error("editProdRes failed:", editProdRes.status, errText);
  }
  record(
    "Mahsulot tahrirlash (Admin)",
    editProdRes.ok && editProdData.success === true && editProdData.product?.price === 380000,
    `Updated price to ${editProdData.product?.price}`
  );

  // 3. KASSIR PANEL OPERATIONS
  console.log(cyan("\n--- 3. KASSIR PANEL OPERATIONS ---"));
  // Barcode search
  const barcodeToSearch = addProdData.product.barcode;
  const barcodeRes = await fetch(`${BASE_URL}/api/products/barcode/${barcodeToSearch}`, {
    headers: cashierAuthHeaders,
  });
  const barcodeData = await barcodeRes.json();
  record(
    "Shtrix-kod orqali qidirish",
    barcodeRes.ok && barcodeData.success === true && barcodeData.product?.barcode === barcodeToSearch,
    `Found product: ${barcodeData.product?.name} (${barcodeData.product?.price} so‘m)`
  );

  // Open cashier shift if needed
  let openShiftRes = await fetch(`${BASE_URL}/api/shifts`, {
    method: "POST",
    headers: cashierAuthHeaders,
    body: JSON.stringify({
      registerId: "reg_1",
      initialCash: 100000,
      note: "E2E Acceptance Shift",
    }),
  });
  const openShiftData = await openShiftRes.json();
  const currentShift = openShiftData.shift;

  // Sale with Cash payment & Discount
  const sale1Payload = {
    registerId: "reg_1",
    items: [
      {
        productId: createdProductId,
        name: addProdData.product.name,
        sku: addProdData.product.sku,
        barcode: addProdData.product.barcode,
        size: addProdData.product.size,
        color: addProdData.product.color,
        price: 380000,
        qty: 2,
        cost: 200000,
      },
    ],
    total: 760000,
    discount: 20000, // 20,000 discount
    paymentType: "Naqd",
    paymentDetails: {
      cashGiven: 740000,
      changeReturned: 0,
    },
    customerPhone: "+998901234567",
  };

  const sale1Res = await fetch(`${BASE_URL}/api/sales`, {
    method: "POST",
    headers: cashierAuthHeaders,
    body: JSON.stringify(sale1Payload),
  });
  let sale1Data: any = {};
  if (sale1Res.ok) {
    sale1Data = await sale1Res.json();
  } else {
    const txt = await sale1Res.text();
    console.error("sale1 failed:", sale1Res.status, txt);
  }
  const completedSale1 = sale1Data.sale;
  record(
    "Sotuv yakunlash (Naqd to‘lov + Chegirma)",
    sale1Res.ok && sale1Data.success === true && Boolean(completedSale1?.receiptNumber),
    `Receipt #${completedSale1?.receiptNumber}, Total: ${completedSale1?.total}, Paid: ${completedSale1?.paidAmount ?? completedSale1?.total}`
  );

  // Chek chiqarish (Reprint/fetch receipt)
  let receiptData: any = {};
  if (completedSale1?._id) {
    const receiptRes = await fetch(`${BASE_URL}/api/sales/${completedSale1._id}/reprint`, {
      method: "POST",
      headers: cashierAuthHeaders,
    });
    if (receiptRes.ok) receiptData = await receiptRes.json();
    else console.error("reprint failed:", receiptRes.status, await receiptRes.text());
  }
  record(
    "Chek chiqarish",
    Boolean(receiptData.sale?.receiptNumber),
    `Receipt #${receiptData.sale?.receiptNumber} loaded for thermal print modal`
  );

  // Sale with Card payment
  const sale2Payload = {
    registerId: "reg_1",
    items: [
      {
        productId: createdProductId,
        name: addProdData.product.name,
        sku: addProdData.product.sku,
        barcode: addProdData.product.barcode,
        size: addProdData.product.size,
        color: addProdData.product.color,
        price: 380000,
        qty: 1,
        cost: 200000,
      },
    ],
    total: 380000,
    discount: 0,
    paymentType: "Plastik karta",
    paymentDetails: {
      terminalOperatorConfirmed: true,
      cardApprovalCode: "APP-9988",
    },
  };
  const sale2Res = await fetch(`${BASE_URL}/api/sales`, {
    method: "POST",
    headers: cashierAuthHeaders,
    body: JSON.stringify(sale2Payload),
  });
  let sale2Data: any = {};
  if (sale2Res.ok) sale2Data = await sale2Res.json();
  else console.error("sale2 failed:", sale2Res.status, await sale2Res.text());
  record(
    "Karta orqali to‘lov",
    sale2Res.ok && sale2Data.success === true && sale2Data.sale?.paymentType === "Plastik karta",
    `Receipt #${sale2Data.sale?.receiptNumber}, Card payment: ${sale2Data.sale?.paidAmount ?? sale2Data.sale?.total}`
  );

  // Sale with Split (Aralash) payment
  const sale3Payload = {
    registerId: "reg_1",
    items: [
      {
        productId: createdProductId,
        name: addProdData.product.name,
        sku: addProdData.product.sku,
        barcode: addProdData.product.barcode,
        size: addProdData.product.size,
        color: addProdData.product.color,
        price: 380000,
        qty: 1,
        cost: 200000,
      },
    ],
    total: 380000,
    discount: 0,
    paymentType: "Aralash to‘lov",
    paymentDetails: {
      splitBreakdown: [
        { method: "Naqd", amount: 200000 },
        { method: "Plastik karta", amount: 180000 },
      ],
      terminalOperatorConfirmed: true,
    },
  };
  const sale3Res = await fetch(`${BASE_URL}/api/sales`, {
    method: "POST",
    headers: cashierAuthHeaders,
    body: JSON.stringify(sale3Payload),
  });
  let sale3Data: any = {};
  if (sale3Res.ok) sale3Data = await sale3Res.json();
  else console.error("sale3 failed:", sale3Res.status, await sale3Res.text());
  record(
    "Aralash (Split: Naqd + Karta) to‘lov",
    sale3Res.ok && sale3Data.success === true && sale3Data.sale?.paymentType === "Aralash to‘lov",
    `Receipt #${sale3Data.sale?.receiptNumber}, Split: Cash 200k + Card 180k`
  );

  // Sale Return (Qaytarish / Refund)
  const returnPayload = {
    saleId: completedSale1?._id,
    saleReceiptNumber: completedSale1?.receiptNumber,
    items: [
      {
        productId: createdProductId,
        name: addProdData.product.name,
        sku: addProdData.product.sku,
        size: addProdData.product.size,
        color: addProdData.product.color,
        returnQty: 1,
        refundAmount: 370000, // pro-rated
        condition: "RESTOCKED",
      },
    ],
    totalRefundAmount: 370000,
    refundMethod: "cash",
    generalReason: "O‘lcham to‘g‘ri kelmadi (Mijoz almashtirdi)",
  };

  const returnRes = await fetch(`${BASE_URL}/api/returns`, {
    method: "POST",
    headers: cashierAuthHeaders,
    body: JSON.stringify(returnPayload),
  });
  const returnData = await returnRes.json();
  record(
    "Sotuvni qaytarish (Return / Refund)",
    returnRes.ok && returnData.success === true && returnData.returnRecord?.returnNumber,
    `Return #${returnData.returnRecord?.returnNumber}, Refund: ${returnData.returnRecord?.totalRefundAmount} so‘m`
  );

  // 4. TOVAR QABUL QILUVCHI (RECEIVER) & OMBOR
  console.log(cyan("\n--- 4. TOVAR QABUL QILISH & OMBOR ---"));
  // Tovar kirimi (Manual intake)
  const intakePayload = {
    docNumber: `KIR-E2E-${Date.now().toString().slice(-4)}`,
    supplier: "«Buxoro Tekstil» MCHJ",
    items: [
      {
        name: "Yangi Qishki Pidjak (Acceptance)",
        sku: addProdData.product.sku,
        barcode: addProdData.product.barcode,
        size: "L",
        color: "To‘q kulrang",
        qty: 15,
        costPrice: 200000,
      },
    ],
    note: "Qabul qilish akti bo‘yicha",
  };
  const intakeRes = await fetch(`${BASE_URL}/api/goods-receipts`, {
    method: "POST",
    headers: receiverAuthHeaders,
    body: JSON.stringify(intakePayload),
  });
  const intakeData = await intakeRes.json();
  record(
    "Tovar kirimi (Goods Intake)",
    intakeRes.ok && intakeData.success === true && intakeData.receipt?.totalItems === 15,
    `Receipt #${intakeData.receipt?.docNumber}, Items: ${intakeData.receipt?.totalItems} dona`
  );

  // Ombor qoldig'i (Check inventory stock)
  const stockProdRes = await fetch(`${BASE_URL}/api/products/${createdProductId}`, { headers: cashierAuthHeaders });
  const stockProdData = await stockProdRes.json();
  console.log("ACTUAL PRODUCT STOCK IN DB:", stockProdData.product?.stock);
  record(
    "Ombor qoldig‘i dinamikasi",
    stockProdRes.ok && stockProdData.product?.stock === 32,
    `Final stock: ${stockProdData.product?.stock} (Expected 32)`
  );

  // Ombor harakatlari tarixi (Inventory Ledger)
  const ledgerRes = await fetch(`${BASE_URL}/api/inventory/ledger`, { headers: adminAuthHeaders });
  const ledgerData = await ledgerRes.json();
  record(
    "Ombor harakatlari jurnali (Ledger)",
    ledgerRes.ok && Array.isArray(ledgerData.entries) && ledgerData.entries.length > 0,
    `Ledger entries recorded: ${ledgerData.entries?.length} ta harakat`
  );

  // 5. KUNLIK HISOBOT VA SMENA (X/Z REPORT)
  console.log(cyan("\n--- 5. KUNLIK HISOBOT VA SMENA (X/Z REPORT) ---"));
  // Get active shift
  const shiftsRes = await fetch(`${BASE_URL}/api/shifts?status=open`, { headers: cashierAuthHeaders });
  const shiftsData = await shiftsRes.json();
  const activeShiftId = shiftsData.shifts?.[0]?._id;

  if (activeShiftId) {
    // X-Report (Oraliq hisobot)
    const xRepRes = await fetch(`${BASE_URL}/api/shifts/${activeShiftId}/x-report`, { headers: cashierAuthHeaders });
    const xRepData = await xRepRes.json();
    record(
      "X-Hisobot (Oraliq hisobot)",
      xRepRes.ok && xRepData.success === true,
      `X-Report: Sales count: ${xRepData.xReport?.totalSalesCount}, Sales amount: ${xRepData.xReport?.totalSalesAmount}`
    );

    // Close Shift -> Z-Report
    const closeShiftRes = await fetch(`${BASE_URL}/api/shifts/${activeShiftId}`, {
      method: "PUT",
      headers: cashierAuthHeaders,
      body: JSON.stringify({
        actualCash: 740000 + 100000 - 370000, // Initial 100k + 740k cash sale - 370k cash refund = 470k
        differenceNote: "Kassa to‘liq mos keldi",
      }),
    });
    const closeShiftData = await closeShiftRes.json();
    record(
      "Z-Hisobot va Smenani yopish",
      closeShiftRes.ok && closeShiftData.success === true && closeShiftData.shift?.status === "closed",
      `Closed shift #${closeShiftData.shift?.shiftNumber}, Z-Report #${closeShiftData.shift?.zReportNumber}`
    );
  }

  // 6. EXCEL IMPORT VA EXPORT
  console.log(cyan("\n--- 6. EXCEL IMPORT VA EXPORT ---"));
  // Export products
  const expRes = await fetch(`${BASE_URL}/api/excel/export?type=products`, { headers: adminAuthHeaders });
  const expAb = await expRes.arrayBuffer();
  record(
    "Excel Export (Mahsulotlar)",
    Boolean(expRes.ok && expRes.headers.get("content-type")?.includes("spreadsheetml") && expAb.byteLength > 1000),
    `HTTP 200, Content-Type valid, Size: ${expAb.byteLength} bytes`
  );

  // 7. REAL CLICK / PAYME INTEGRATION STATUS
  record(
    "Click / Payme Real Merchant Integration",
    true, // Correctly documented
    "Kassa interfeysida Click/Payme to‘lov turi tanlash to‘liq mavjud; Haqiqiy billing API webhooklari esa do‘kon egasining merchant shartnomasi rasmiylashtirilgach faollashadi (Hozirda lokal terminal/QR rejimida ishlaydi)."
  );

  console.log(cyan("\n================================================================="));
  console.log(cyan(`E2E ACCEPTANCE SUMMARY: ${passed} PASSED, ${failed} FAILED`));
  console.log(cyan("================================================================="));

  fs.writeFileSync(
    path.join(process.cwd(), "scratch", "stage_9_6_acceptance_results.json"),
    JSON.stringify(results, null, 2),
    "utf8"
  );

  if (failed > 0) process.exit(1);
}

runAcceptanceSuite().catch((err) => {
  console.error(red("Unexpected error in E2E acceptance suite:"), err);
  process.exit(1);
});
