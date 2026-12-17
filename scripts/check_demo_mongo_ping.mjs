import dns from "node:dns";
import { MongoClient } from "mongodb";

async function main() {
  const uri = (process.env.MONGODB_URI || "").trim();
  const dbName = (process.env.MONGODB_DB_NAME || "").trim();

  if (dbName !== "kiyim_pos_demo") {
    console.error(
      `[XATO] MONGODB_DB_NAME faqat "kiyim_pos_demo" bo'lishi shart (hozirgi: "${dbName || "bo'sh"}").`
    );
    process.exit(1);
  }

  if (!uri || uri.includes("<username>") || uri.includes("<password>") || uri.includes("<cluster-url>")) {
    console.error("[XATO] MONGODB_URI .env.demo.seed faylida to'liq sozlanmagan.");
    process.exit(1);
  }

  if (uri.includes("127.0.0.1") || uri.includes("localhost")) {
    console.error("[XATO] MONGODB_URI localhost ga yo'naltirilgan; MongoDB Atlas demo URI kutilmoqda.");
    process.exit(1);
  }

  // Check if URI path specifies a different database name than kiyim_pos_demo
  try {
    const afterHost = uri.split("://")[1]?.split("/")[1]?.split("?")[0] || "";
    if (afterHost && afterHost !== "kiyim_pos_demo") {
      console.error(
        `[XATO] MONGODB_URI ichidagi baza nomi ("${afterHost}") "kiyim_pos_demo" ga mos emas!`
      );
      process.exit(1);
    }
  } catch {}

  if (uri.startsWith("mongodb+srv://")) {
    dns.setServers(["1.1.1.1", "8.8.8.8"]);
  }

  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 5000,
  });

  try {
    await client.connect();
    const res = await client.db(dbName).command({ ping: 1 });
    if (res && res.ok === 1) {
      console.log("[PASS] MongoDB Atlas read-only ping muvaffaqiyatli (Baza: kiyim_pos_demo).");
    } else {
      console.error("[XATO] MongoDB ping kutilgan javobni bermadi.");
      process.exit(1);
    }
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error("[XATO] MongoDB ulanish tekshiruvi muvaffaqiyatsiz:", err.message);
  process.exit(1);
});
