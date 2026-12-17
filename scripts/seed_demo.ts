import { setServers } from "node:dns";
import { MongoClient } from "mongodb";
import { buildSyntheticDemoDataset, DemoSeedPasswords } from "../src/lib/demo-seed";

export const ALLOWED_DEMO_DB_NAME = "kiyim_pos_demo";

export function validateDemoSeedGuard(params: {
  dbName: string;
  confirmed: boolean;
}): void {
  const cleanName = (params.dbName || "").trim();
  if (cleanName === "kiyim_pos" || cleanName !== ALLOWED_DEMO_DB_NAME) {
    throw new Error(
      `XAVFSIZLIK TO'SIG'I: Demo seed faqat "${ALLOWED_DEMO_DB_NAME}" bazasiga yozishi mumkin (berilgan: "${cleanName || "bo'sh"}"). Production bazasiga yozish qat'iyan taqiqlangan!`
    );
  }
  if (!params.confirmed) {
    throw new Error(
      'TASDIQ TALAB QILINADI: Seed skriptini ishga tushirish uchun "--confirm" flagi yoki CONFIRM_DEMO_SEED=YES muhit o\'zgaruvchisini bering.'
    );
  }
}

export async function runIdempotentDemoSeed(
  targetDb: {
    collection: (name: string) => {
      updateOne: (filter: any, update: any, options: any) => Promise<any>;
    };
  },
  dbName: string,
  options: { confirmed: boolean; passwords?: Partial<DemoSeedPasswords> }
): Promise<{ insertedCounts: Record<string, number> }> {
  validateDemoSeedGuard({ dbName, confirmed: options.confirmed });

  const dataset = await buildSyntheticDemoDataset(options.passwords);
  const collections: Array<[string, any[]]> = [
    ["users", dataset.users],
    ["registers", dataset.registers],
    ["products", dataset.products],
    ["sales", dataset.sales],
    ["audit_logs", dataset.audit_logs],
    ["bonus_cards", dataset.bonus_cards || []],
  ];

  const insertedCounts: Record<string, number> = {};

  for (const [name, docs] of collections) {
    let inserted = 0;
    for (const doc of docs) {
      const res = await targetDb.collection(name).updateOne(
        { _id: doc._id },
        { $setOnInsert: doc },
        { upsert: true }
      );
      if (res && res.upsertedCount > 0) inserted += 1;
    }
    insertedCounts[name] = inserted;
  }

  const settRes = await targetDb.collection("settings").updateOne(
    { _id: "global" },
    { $setOnInsert: { _id: "global", ...dataset.settings } },
    { upsert: true }
  );
  insertedCounts["settings"] = settRes && settRes.upsertedCount > 0 ? 1 : 0;

  return { insertedCounts };
}

async function main() {
  const uri = process.env.MONGODB_URI;
  const dbName = (process.env.MONGODB_DB_NAME || "").trim();
  const confirmed =
    process.argv.includes("--confirm") || process.env.CONFIRM_DEMO_SEED === "YES";

  validateDemoSeedGuard({ dbName, confirmed });

  if (!uri) {
    throw new Error("MONGODB_URI muhit o'zgaruvchisi sozlanmagan.");
  }

  if (uri.startsWith("mongodb+srv://")) {
    setServers(["1.1.1.1", "8.8.8.8"]);
  }

  const client = new MongoClient(uri);
  await client.connect();

  try {
    const db = client.db(dbName);
    const { insertedCounts } = await runIdempotentDemoSeed(db, dbName, { confirmed });
    console.log(
      `[DemoSeed] Muvaffaqiyatli yakunlandi (DB: ${dbName}). Yangi qo'shilgan yozuvlar:`,
      insertedCounts
    );
  } finally {
    await client.close();
  }
}

if (typeof require !== "undefined" && require.main === module) {
  main().catch((err) => {
    console.error("[DemoSeed] Xatolik:", err.message);
    process.exit(1);
  });
}
