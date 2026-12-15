export type UserRole = "ADMIN" | "KASSIR" | "TOVAR_QABUL_QILUVCHI";

export interface User {
  _id: string;
  name: string;
  login: string;
  email?: string;
  phone?: string;
  passwordHash: string;
  role: UserRole;
  registerId?: string; // Only for KASSIR (e.g. "reg_1")
  registerName?: string;
  canCrossRegisterReturn?: boolean; // Kassir boshqa kassaning chekini qaytara oladimi
  isBlocked: boolean;
  isPendingApproval?: boolean;
  mustChangePassword: boolean;
  refreshTokenHash?: string; // Serverda saqlanuvchi SHA-256 hash
  prevRefreshTokenHash?: string; // Concurrency-safe rotation uchun avvalgi hash
  prevRotatedAt?: string; // Oxirgi rotation vaqti (in-flight idempotency uchun)
  adminUnlockedAt?: string;  // Admin paneli oxirgi unlock/faollik vaqti (30s qulflash uchun)
  isEmailVerified?: boolean; // Email tasdiqlanganlik holati
  verificationCode?: string; // 6 xonali tasdiqlash kodi
  verificationCodeExpiresAt?: string; // Kodning amal qilish muddati
  createdAt: string;
  updatedAt: string;
}

export type SafeUser = Omit<User, "passwordHash" | "refreshTokenHash" | "prevRefreshTokenHash" | "verificationCode">;

export interface Register {
  _id: string;
  name: string;
  code: string;
  status: "active" | "inactive";
  description?: string;
  createdAt: string;
}

export interface Product {
  _id: string;
  name: string;
  sku: string;
  barcode: string;
  category: string;
  size: string;
  color: string;
  price: number;
  cost: number;
  stock: number;
  defectiveStock?: number; // Nuqsonli / brak mahsulotlar qoldig'i (sotuvda ko'rinmaydi)
  quarantineStock?: number; // Tekshiruvdagi / karantin mahsulotlar qoldig'i (sotuvda ko'rinmaydi)
  sold: number;
  minStock: number;
  allowDiscount?: boolean; // Chegirmaga ruxsat berish yoki taqiqlash
  isBonusStampEligible?: boolean; // 11-bepul aksiyasiga kiradimi
  createdAt: string;
  updatedAt: string;
}

export type DiscountType = "PERCENT" | "FIXED";

export interface Discount {
  _id: string;
  name: string;
  code?: string;
  type: DiscountType; // "PERCENT" yoki "FIXED"
  value: number; // 10 (%) yoki 25000 (so'm)
  minOrderAmount?: number; // Minimal xarid summasi
  maxDiscountAmount?: number; // Maksimal chegirma summasi (foiz bo'lsa chegaralash)
  excludedProductIds?: string[]; // Chegirma tatbiq etilmaydigan mahsulotlar
  isActive: boolean; // Faol yoki o'chirilgan
  createdBy?: string;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SaleItem {
  productId: string;
  name: string;
  sku: string;
  barcode: string;
  size: string;
  color: string;
  price: number;
  costPrice?: number;
  qty: number;
  total: number;
}

export type PaymentMethod = "Naqd" | "Naqd pul" | "Plastik karta" | "Click" | "Payme" | "Click / Payme" | "Aralash to‘lov";
export type PaymentStatus = "pending" | "paid" | "failed" | "cancelled" | "refunded";

export interface SplitPaymentDetail {
  method: "Naqd" | "Plastik karta" | "Click" | "Payme";
  amount: number;
  reference?: string;
}

export interface SalePaymentDetails {
  cashGiven?: number;
  changeReturned?: number;
  cardApprovalCode?: string;
  terminalOperatorConfirmed?: boolean;
  clickTransId?: string;
  paymeTransId?: string;
  splitBreakdown?: SplitPaymentDetail[];
  isSandbox?: boolean;
  paymentNote?: string;
}

export interface Sale {
  _id: string;
  receiptNumber: string;
  registerId: string;
  registerName: string;
  cashierId: string;
  cashierName: string;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  discountId?: string;
  discountName?: string;
  discountType?: "PROMO" | "MANUAL_CASHIER" | "ADMIN_OVERRIDE";
  discountAuthorId?: string;
  discountAuthorName?: string;
  discountReason?: string;
  total: number;
  paymentType: PaymentMethod;
  paymentStatus?: PaymentStatus;
  paymentDetails?: SalePaymentDetails;
  isReprint?: boolean;
  reprintCount?: number;
  lastReprintedAt?: string;
  shiftId?: string;
  clientSaleId?: string;
  bonusCardId?: string;
  bonusCardNumber?: string;
  bonusUsed?: number;
  bonusEarned?: number;
  freeItemCount?: number;
  freeItemDiscount?: number;
  isTest?: boolean;
  createdAt: string;
}

export interface GoodsReceiptItem {
  productId?: string;
  name: string;
  sku: string;
  barcode: string;
  size: string;
  color: string;
  qty: number;
  costPrice?: number;
}

export interface GoodsReceiptCorrection {
  correctedBy: string;
  correctedAt: string;
  reason: string;
  oldItems: GoodsReceiptItem[];
  newItems: GoodsReceiptItem[];
}

export interface GoodsReceipt {
  _id: string;
  docNumber: string;
  invoiceNumber?: string;
  supplier?: string;
  receiverId: string;
  receiverName: string;
  items: GoodsReceiptItem[];
  totalItems: number;
  status: "confirmed" | "corrected";
  note?: string;
  createdAt: string;
  corrections: GoodsReceiptCorrection[];
}

export interface AuditLog {
  _id: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  action: string;
  entity:
    | "auth"
    | "bonus_card"
    | "user"
    | "product"
    | "sale"
    | "goods_receipt"
    | "inventory"
    | "settings"
    | "discount"
    | "cart"
    | "payment"
    | "receipt"
    | "return"
    | "write_off"
    | "ledger"
    | "shift"
    | "report";
  entityId?: string;
  oldValue?: any;
  newValue?: any;
  timestamp: string;
}

// ==========================================
// STAGE 6: RETURNS, WRITE-OFF & INVENTORY LEDGER
// ==========================================

export type ReturnStockCondition = "RESTOCKED" | "DEFECTIVE" | "QUARANTINE";

export type ReturnReason =
  | "mijoz_fikrini_o'zgartirdi"
  | "o'lcham_mos_kelmadi"
  | "nuqsonli_mahsulot"
  | "noto'g'ri_mahsulot"
  | "boshqa_sabab";

export type RefundMethod = "Naqd" | "Plastik karta" | "Click" | "Payme";

export interface ReturnItem {
  productId: string;
  name: string;
  sku: string;
  barcode: string;
  size: string;
  color: string;
  price: number;
  costPrice?: number;
  soldQty: number;
  returnQty: number;
  refundUnitAmount: number; // Chegirmalar hisobga olingan donabay qaytarish narxi
  refundPrice?: number; // alias
  refundTotalAmount: number; // refundUnitAmount * returnQty
  condition: ReturnStockCondition;
  reason: ReturnReason | string;
  note?: string;
}

export interface ReturnRecord {
  _id: string;
  returnNumber: string; // Masalan: "RET-109283"
  saleId: string;
  saleReceiptNumber: string;
  receiptNumber?: string; // alias
  registerId: string;
  registerName: string;
  saleRegisterId?: string; // Asl savdo qilingan kassa IDsi
  saleRegisterName?: string; // Asl savdo qilingan kassa nomi
  isCrossRegister?: boolean; // Kassalararo qaytarish ekanligi belgisi
  cashierId: string;
  cashierName: string;
  items: ReturnItem[];
  totalRefundAmount: number;
  refundMethod: RefundMethod;
  refundStatus: "completed" | "pending" | "failed";
  refundReference?: string; // Karta slip yoki tranzaksiya ID
  originalPaymentType: PaymentMethod;
  generalReason: string;
  shiftId?: string;
  clientReturnId?: string; // Idempotency replay protection
  isTest?: boolean;
  createdAt: string;
}

export type WriteOffReason =
  | "nuqson"
  | "yo'qolgan"
  | "shikastlangan"
  | "yaroqsiz"
  | "inventarizatsiya_farqi"
  | "boshqa"
  | "NUQSON"
  | "YOQOLGAN"
  | "SHIKASTLANGAN"
  | "YAROQSIZ"
  | "INVENTARIZATSIYA_FARQI"
  | "BOSHQA";

export interface WriteOffItem {
  productId: string;
  name: string;
  sku: string;
  barcode: string;
  size: string;
  color: string;
  currentStock: number;
  qty: number;
  quantity?: number; // alias
  costPrice: number;
  cost?: number; // alias
  totalCost: number;
  reason: WriteOffReason | string;
  note?: string;
}

export interface WriteOffRecord {
  _id: string;
  docNumber: string; // Masalan: "WO-209182"
  writeOffNumber?: string; // alias
  items: WriteOffItem[];
  totalItemsCount: number;
  totalQuantity?: number; // alias
  totalCostAmount: number;
  totalCost?: number; // alias
  generalReason: WriteOffReason | string;
  reason?: string; // alias
  note?: string;
  generalNote?: string; // alias
  authorId: string;
  authorName: string;
  userName?: string; // alias
  authorRole: UserRole;
  userRole?: string; // alias
  clientWriteOffId?: string; // Idempotency replay protection
  createdAt: string;
}

export type InventoryLedgerMovementType =
  | "GOODS_RECEIPT"
  | "SALE"
  | "RETURN"
  | "WRITE_OFF"
  | "STOCK_ADJUSTMENT"
  | "TRANSFER";

export interface InventoryLedgerEntry {
  _id: string;
  productId: string;
  productName: string;
  sku: string;
  barcode: string;
  size: string;
  color: string;
  previousStock: number;
  changeQty: number; // ijobiy (+) yoki manfiy (-) o'zgarish
  newStock: number;
  movementType: InventoryLedgerMovementType;
  reason: string;
  referenceId: string; // Chek №, Kirim №, Return №, Write-Off №
  userId: string;
  userName: string;
  userRole: UserRole;
  createdAt: string;
}

export interface ParkedCartItem {
  productId: string;
  name: string;
  sku: string;
  barcode: string;
  size: string;
  color: string;
  price: number;
  qty: number;
  allowDiscount?: boolean;
}

export interface ParkedCart {
  _id: string;
  name: string;
  note?: string;
  registerId: string;
  registerName: string;
  cashierId: string;
  cashierName: string;
  items: ParkedCartItem[];
  subtotal: number;
  discountMode?: "none" | "promo" | "manual";
  selectedPromoId?: string;
  manualDiscountSum?: number;
  createdAt: string;
  updatedAt?: string;
}

export interface StoreSettings {
  storeName: string;
  lowStockThreshold: number;
  showReceiptModal: boolean;
  currency: string;
  allowCashierDiscount?: boolean; // Kassir o'zi chegirma bera oladimi
  maxCashierDiscountPercent?: number; // Kassir uchun ruxsat etilgan max chegirma foizi (masalan 5%)
  maxCashierDiscountFixed?: number; // Kassir uchun ruxsat etilgan max chegirma summasi (masalan 50,000 so'm)
  allowCashierCrossRegisterReturns?: boolean; // Kassirlarga kassalararo qaytarishga global ruxsat berish
}

// ==========================================
// STAGE 7: KASSA SMENALARI, X/Z VA ANALITIKA
// ==========================================

export type ShiftStatus = "open" | "closed";

export interface CashShiftOperation {
  id: string;
  type: "CASH_IN" | "CASH_OUT";
  amount: number;
  reason: string;
  timestamp: string;
  userId: string;
  userName: string;
}

export interface CashShift {
  _id: string;
  shiftNumber: string; // Masalan: "SHF-1029"
  registerId: string;
  registerName: string;
  cashierId: string;
  cashierName: string;
  openedAt: string;
  closedAt?: string;
  status: ShiftStatus; // "open" | "closed"
  initialCash: number; // Boshlang'ich naqd pul

  // Savdolar summasi va soni
  totalSalesCount: number;
  totalSalesAmount: number;

  // To'lov turlari bo'yicha savdo
  cashSalesAmount: number;
  cardSalesAmount: number;
  clickSalesAmount: number;
  paymeSalesAmount: number;
  splitSalesAmount: number;

  // Qaytarishlar (Returns)
  totalReturnsCount: number;
  totalReturnsAmount: number;
  cashReturnsAmount: number;
  cardReturnsAmount: number;
  clickReturnsAmount: number;
  paymeReturnsAmount: number;

  // Chegirmalar
  totalDiscountsAmount: number;

  // Sof tushum (Net revenue = totalSalesAmount - totalReturnsAmount)
  netRevenue: number;

  // Naqd pul hisob-kitobi
  cashIn?: number;
  cashOut?: number;
  cashOperations?: CashShiftOperation[];
  expectedCash: number; // initialCash + cashSalesAmount - cashReturnsAmount + cashIn - cashOut
  actualCash?: number; // Smena yopilishida kassir sanagan naqd pul
  difference?: number; // actualCash - expectedCash (kamomad yoki ortiqcha)
  differenceNote?: string; // Farq bo'lsa majburiy izoh
  closeNote?: string;

  // Z-hisobot raqami
  zReportNumber?: string; // Masalan: "Z-0042"
  zReportGeneratedAt?: string;

  clientShiftId?: string; // Idempotency
  isTest?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface XReport {
  reportType: "X_REPORT";
  generatedAt: string;
  shiftId: string;
  shiftNumber: string;
  registerId: string;
  registerName: string;
  cashierId: string;
  cashierName: string;
  openedAt: string;
  initialCash: number;

  totalSalesCount: number;
  grossSalesAmount: number;
  totalDiscountsAmount: number;

  byPaymentMethod: {
    cash: number;
    card: number;
    click: number;
    payme: number;
    split: number;
  };

  totalReturnsCount: number;
  totalReturnsAmount: number;
  returnsByPaymentMethod: {
    cash: number;
    card: number;
    click: number;
    payme: number;
  };

  netRevenue: number;
  currentExpectedCash: number;
  cashIn?: number;
  cashOut?: number;
  cashOperations?: CashShiftOperation[];
  isTest?: boolean;
}

export interface ZReport {
  reportType: "Z_REPORT";
  zReportNumber: string;
  generatedAt: string;
  shiftId: string;
  shiftNumber: string;
  registerId: string;
  registerName: string;
  cashierId: string;
  cashierName: string;
  openedAt: string;
  closedAt: string;
  initialCash: number;

  totalSalesCount: number;
  grossSalesAmount: number;
  totalDiscountsAmount: number;

  byPaymentMethod: {
    cash: number;
    card: number;
    click: number;
    payme: number;
    split: number;
  };

  totalReturnsCount: number;
  totalReturnsAmount: number;
  returnsByPaymentMethod: {
    cash: number;
    card: number;
    click: number;
    payme: number;
  };

  netRevenue: number;
  expectedCash: number;
  actualCash: number;
  difference: number;
  differenceNote?: string;
  closeNote?: string;
  cashIn?: number;
  cashOut?: number;
  cashOperations?: CashShiftOperation[];
  isTest?: boolean;
}

export interface AnalyticsSummary {
  period: "today" | "week" | "month" | "custom";
  dateFrom: string;
  dateTo: string;

  totalSalesCount: number;
  grossRevenue: number;
  totalDiscounts: number;
  totalReturnsCount: number;
  totalReturnsAmount: number;
  totalWriteOffsCount: number;
  totalWriteOffsCost: number;

  netRevenue: number;
  cogs: number; // Cost of Goods Sold
  grossProfit: number; // netRevenue - cogs
  profitMarginPercent: number;
  averageCheck: number;

  paymentBreakdown: {
    cash: { amount: number; count: number; percent: number };
    card: { amount: number; count: number; percent: number };
    click: { amount: number; count: number; percent: number };
    payme: { amount: number; count: number; percent: number };
    split: { amount: number; count: number; percent: number };
  };

  topSellingProducts: {
    productId: string;
    name: string;
    sku: string;
    category: string;
    soldQty: number;
    revenue: number;
    cost: number;
    profit: number;
  }[];

  slowMovingProducts: {
    productId: string;
    name: string;
    sku: string;
    currentStock: number;
    soldQty: number;
    stockValuation: number;
  }[];

  cashierPerformance: {
    cashierId: string;
    cashierName: string;
    salesCount: number;
    totalRevenue: number;
    returnsCount: number;
    returnsAmount: number;
    averageCheck: number;
  }[];

  timeline: {
    date: string;
    salesCount: number;
    revenue: number;
    profit: number;
  }[];

  lowStockCount: number;

  shiftSummary?: {
    openShiftsCount: number;
    closedShiftsCount: number;
    totalShortage: number; // Jami kamomad summasi (musbat son qilib beriladi)
    totalSurplus: number;  // Jami ortiqchalik summasi
    netDifference: number; // actualCash - expectedCash sof farqi
  };
}

export interface BonusCard {
  _id: string;
  cardNumber: string; // 16 xonali noyob karta raqami
  customerName: string;
  phone?: string;
  telegramId?: string;
  bonusBalance: number;
  stampCount: number; // 0..10 (har 10 mos xariddan keyin 11-bepul)
  totalSpent: number;
  totalPurchases: number;
  isActive: boolean;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export type BonusTransactionType = "EARN" | "REDEEM" | "FREE_11TH" | "ADJUST";

export interface BonusTransaction {
  _id: string;
  cardId: string;
  cardNumber: string;
  saleId?: string;
  receiptNumber?: string;
  type: BonusTransactionType;
  amount: number;
  stampsDelta: number;
  balanceAfter: number;
  note?: string;
  cashierId?: string;
  cashierName?: string;
  createdAt: string;
}
