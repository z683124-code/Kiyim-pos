import bcrypt from "bcryptjs";
import {
  defaultRegisters,
  defaultProducts,
  defaultSettings,
  LocalStoreData,
} from "./db-defaults";
import { User, Sale, BonusCard } from "@/types";

export interface DemoSeedPasswords {
  adminPassword: string;
  cashierPassword: string;
  receiverPassword: string;
}

/**
 * Generates a 100% synthetic, isolated demo dataset without touching any production files.
 * Passwords must be provided via arguments or DEMO_*_PASSWORD environment variables.
 */
export async function buildSyntheticDemoDataset(
  passwords?: Partial<DemoSeedPasswords>
): Promise<LocalStoreData> {
  const adminPwd = passwords?.adminPassword || process.env.DEMO_ADMIN_PASSWORD || "";
  const cashierPwd = passwords?.cashierPassword || process.env.DEMO_CASHIER_PASSWORD || "";
  const receiverPwd = passwords?.receiverPassword || process.env.DEMO_RECEIVER_PASSWORD || "";

  if (!adminPwd || !cashierPwd || !receiverPwd) {
    throw new Error(
      "Demo seed parollari berilmagan (DEMO_ADMIN_PASSWORD, DEMO_CASHIER_PASSWORD, DEMO_RECEIVER_PASSWORD)."
    );
  }

  const now = new Date().toISOString();
  const [adminHash, cashierHash, receiverHash] = await Promise.all([
    bcrypt.hash(adminPwd, 10),
    bcrypt.hash(cashierPwd, 10),
    bcrypt.hash(receiverPwd, 10),
  ]);

  const users: User[] = [
    {
      _id: "demo_admin_1",
      name: "Demo Admin",
      login: "demo.admin@kiyimpos.uz",
      email: "demo.admin@kiyimpos.uz",
      phone: "+998900000001",
      passwordHash: adminHash,
      role: "ADMIN",
      isBlocked: false,
      isPendingApproval: false,
      mustChangePassword: false,
      adminUnlockedAt: now,
      createdAt: now,
      updatedAt: now,
    },
    {
      _id: "demo_cashier_1",
      name: "Demo Kassir",
      login: "demo.cashier@kiyimpos.uz",
      email: "demo.cashier@kiyimpos.uz",
      phone: "+998900000002",
      passwordHash: cashierHash,
      role: "KASSIR",
      registerId: "reg_1",
      registerName: "Kassa 1",
      isBlocked: false,
      isPendingApproval: false,
      mustChangePassword: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      _id: "demo_receiver_1",
      name: "Demo Omborchi",
      login: "demo.receiver@kiyimpos.uz",
      email: "demo.receiver@kiyimpos.uz",
      phone: "+998900000003",
      passwordHash: receiverHash,
      role: "TOVAR_QABUL_QILUVCHI",
      isBlocked: false,
      isPendingApproval: false,
      mustChangePassword: false,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const sampleSale: Sale = {
    _id: "demo_sale_1",
    receiptNumber: "DEMO-100001",
    registerId: "reg_1",
    registerName: "Kassa 1",
    cashierId: "demo_cashier_1",
    cashierName: "Demo Kassir",
    items: [
      {
        productId: "prod_1",
        name: "Classic oversize futbolka",
        sku: "TSH-001-BLK-L",
        barcode: "478000100001",
        size: "L",
        color: "Qora",
        price: 129000,
        costPrice: 70000,
        qty: 1,
        total: 129000,
      },
    ],
    subtotal: 129000,
    discount: 0,
    total: 129000,
    paymentType: "Naqd",
    paymentStatus: "paid",
    paymentDetails: { cashGiven: 150000, changeReturned: 21000 },
    isReprint: false,
    reprintCount: 0,
    createdAt: now,
  };

  const sampleBonusCard: BonusCard = {
    _id: "demo_bc_1",
    cardNumber: "7700000000000004",
    customerName: "Demo Mijoz",
    phone: "+998900000099",
    bonusBalance: 6450,
    stampCount: 2,
    totalSpent: 129000,
    totalPurchases: 1,
    isActive: true,
    createdBy: "demo_cashier_1",
    createdAt: now,
    updatedAt: now,
  };

  return {
    users,
    registers: defaultRegisters,
    products: defaultProducts,
    sales: [sampleSale],
    goods_receipts: [],
    audit_logs: [
      {
        _id: "demo_log_1",
        userId: "system",
        userName: "Tizim",
        userRole: "ADMIN",
        action: "Sun'iy demo baza yaratildi",
        entity: "settings",
        timestamp: now,
      },
    ],
    settings: { ...defaultSettings, storeName: "KIYIM POS (DEMO)" },
    discounts: [],
    parked_carts: [],
    returns: [],
    write_offs: [],
    inventory_ledger: [],
    shifts: [],
    bonus_cards: [sampleBonusCard],
    bonus_transactions: [],
  };
}
