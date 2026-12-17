import assert from "node:assert/strict";
import { validateDemoSeedGuard, runIdempotentDemoSeed } from "./seed_demo";

function createInMemoryMockDb() {
  const store = new Map<string, Map<string, any>>();
  return {
    store,
    collection(name: string) {
      if (!store.has(name)) store.set(name, new Map());
      const col = store.get(name)!;
      return {
        async updateOne(filter: any, update: any, options: any) {
          const id = String(filter._id);
          if (col.has(id)) {
            return { matchedCount: 1, upsertedCount: 0 };
          }
          if (options?.upsert && update?.$setOnInsert) {
            col.set(id, { ...update.$setOnInsert });
            return { matchedCount: 0, upsertedCount: 1 };
          }
          return { matchedCount: 0, upsertedCount: 0 };
        },
      };
    },
  };
}

async function run() {
  console.log("=== VERCEL DEMO STAGE 2: SEED & SECURITY GUARD TESTS ===");

  // 1. Production DB name & wrong DB names must be strictly rejected
  assert.throws(() => validateDemoSeedGuard({ dbName: "kiyim_pos", confirmed: true }));
  assert.throws(() => validateDemoSeedGuard({ dbName: "", confirmed: true }));
  assert.throws(() => validateDemoSeedGuard({ dbName: "other_db", confirmed: true }));

  // 2. Explicit confirmation must be required
  assert.throws(() => validateDemoSeedGuard({ dbName: "kiyim_pos_demo", confirmed: false }));
  console.log("[PASS] 1. Seed guard rejects production DB & unconfirmed runs");

  // 3. Idempotent seed test (first run inserts, second run preserves & does not delete)
  const mockDb = createInMemoryMockDb();
  mockDb.store.set("products", new Map([["existing_custom_demo_prod", { _id: "existing_custom_demo_prod", name: "Existing" }]]));

  const passwords = {
    adminPassword: "DemoAdmin#Test2026",
    cashierPassword: "DemoCashier#Test2026",
    receiverPassword: "DemoReceiver#Test2026",
  };

  const firstRun = await runIdempotentDemoSeed(mockDb, "kiyim_pos_demo", {
    confirmed: true,
    passwords,
  });
  assert.equal(firstRun.insertedCounts.users, 3);
  assert.equal(firstRun.insertedCounts.products, 7);
  assert.equal(mockDb.store.get("products")!.has("existing_custom_demo_prod"), true);

  // Re-run must NOT delete existing data and must insert 0 duplicates
  const secondRun = await runIdempotentDemoSeed(mockDb, "kiyim_pos_demo", {
    confirmed: true,
    passwords,
  });
  assert.equal(secondRun.insertedCounts.users, 0);
  assert.equal(secondRun.insertedCounts.products, 0);
  assert.equal(secondRun.insertedCounts.settings, 0);
  assert.equal(mockDb.store.get("products")!.size, 8); // 7 seeded + 1 existing preserved
  console.log("[PASS] 2. Idempotent seed preserves existing data & skips duplicates on re-run");

  // 4. Missing passwords must fail
  await assert.rejects(() =>
    runIdempotentDemoSeed(mockDb, "kiyim_pos_demo", { confirmed: true, passwords: {} })
  );
  console.log("[PASS] 3. Missing env passwords rejected");

  console.log("=== ALL VERCEL DEMO STAGE 2 TESTS PASSED ===");
}

run().catch((err) => {
  console.error("STAGE 2 TEST FAILED:", err);
  process.exit(1);
});
