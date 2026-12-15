import {
  User,
  Register,
  Product,
  Sale,
  GoodsReceipt,
  AuditLog,
  StoreSettings,
  Discount,
  ParkedCart,
  ReturnRecord,
  WriteOffRecord,
  InventoryLedgerEntry,
  CashShift,
  BonusCard,
  BonusTransaction,
} from "@/types";

export interface LocalStoreData {
  users: User[];
  registers: Register[];
  products: Product[];
  sales: Sale[];
  goods_receipts: GoodsReceipt[];
  audit_logs: AuditLog[];
  settings: StoreSettings;
  discounts: Discount[];
  parked_carts: ParkedCart[];
  returns: ReturnRecord[];
  write_offs: WriteOffRecord[];
  inventory_ledger: InventoryLedgerEntry[];
  shifts: CashShift[];
  bonus_cards?: BonusCard[];
  bonus_transactions?: BonusTransaction[];
}

export const defaultRegisters: Register[] = [
  { _id: "reg_1", name: "Kassa 1", code: "KAS-1", status: "active", description: "Bosh zal kassasi", createdAt: "2026-01-01T00:00:00.000Z" },
  { _id: "reg_2", name: "Kassa 2", code: "KAS-2", status: "active", description: "Erkaklar bo‘limi kassasi", createdAt: "2026-01-01T00:00:00.000Z" },
  { _id: "reg_3", name: "Kassa 3", code: "KAS-3", status: "active", description: "Ayollar bo‘limi kassasi", createdAt: "2026-01-01T00:00:00.000Z" },
];

export const defaultProducts: Product[] = [
  { _id: "prod_1", name: "Classic oversize futbolka", sku: "TSH-001-BLK-L", barcode: "478000100001", category: "Futbolka", size: "L", color: "Qora", price: 129000, cost: 70000, stock: 18, sold: 7, minStock: 5, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" },
  { _id: "prod_2", name: "Classic oversize futbolka", sku: "TSH-001-BLK-M", barcode: "478000100011", category: "Futbolka", size: "M", color: "Qora", price: 129000, cost: 70000, stock: 10, sold: 4, minStock: 5, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" },
  { _id: "prod_3", name: "Basic futbolka", sku: "TSH-002-WHT-M", barcode: "478000100002", category: "Futbolka", size: "M", color: "Oq", price: 89000, cost: 45000, stock: 42, sold: 12, minStock: 5, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" },
  { _id: "prod_4", name: "Straight fit jinsi", sku: "JNS-001-BLU-32", barcode: "478000100003", category: "Shim", size: "32", color: "Ko‘k", price: 259000, cost: 160000, stock: 9, sold: 4, minStock: 5, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" },
  { _id: "prod_5", name: "Hudi premium", sku: "HD-001-GRY-XL", barcode: "478000100004", category: "Hudi", size: "XL", color: "Kulrang", price: 319000, cost: 190000, stock: 6, sold: 3, minStock: 5, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" },
  { _id: "prod_6", name: "Ayollar ko‘ylagi", sku: "DRS-001-BEI-M", barcode: "478000100005", category: "Ko‘ylak", size: "M", color: "Bej", price: 289000, cost: 170000, stock: 14, sold: 5, minStock: 5, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" },
  { _id: "prod_7", name: "Sport shim", sku: "SP-001-BLK-L", barcode: "478000100006", category: "Shim", size: "L", color: "Qora", price: 199000, cost: 110000, stock: 3, sold: 2, minStock: 5, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" },
];

export const defaultSettings: StoreSettings = {
  storeName: "KIYIM STORE",
  lowStockThreshold: 5,
  showReceiptModal: true,
  currency: "so‘m",
  allowCashierDiscount: false,
  maxCashierDiscountPercent: 10,
  maxCashierDiscountFixed: 50000,
  allowCashierCrossRegisterReturns: false,
};
