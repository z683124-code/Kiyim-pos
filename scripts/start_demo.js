const { spawn } = require("child_process");
const path = require("path");

const projectRoot = path.resolve(__dirname, "..");
const port = process.env.DEMO_PORT || "3005";
const isProdServer = process.argv.includes("--prod");
const nextBin = path.join(projectRoot, "node_modules", "next", "dist", "bin", "next");
const nextArgs = isProdServer ? ["start", "-p", port] : ["dev", "-p", port];

console.log("=================================================================");
console.log("  KIYIM POS — PRESENTATION DEMO MODE");
console.log("  Demo Baza : scratch/presentation_demo/pos_store.demo.db");
console.log("  Production: data/pos_store.db & data/pos_store.json (HIMOYALANGAN)");
console.log(`  URL       : http://localhost:${port}`);
console.log("  Chiqish   : Ctrl+C (Production rejimiga qaytish uchun: npm run dev)");
console.log("=================================================================");

const child = spawn(process.execPath, [nextBin, ...nextArgs], {
  cwd: projectRoot,
  stdio: "inherit",
  env: {
    ...process.env,
    KIYIM_POS_DEMO_MODE: "true",
    PORT: port,
  },
});

child.on("exit", (code) => {
  process.exit(code ?? 0);
});
