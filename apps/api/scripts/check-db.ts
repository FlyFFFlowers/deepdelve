import Database from "better-sqlite3";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, "..", "..", "..", "data", "agent.db");

try {
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.exec("CREATE TABLE IF NOT EXISTS _health (id INTEGER PRIMARY KEY)");
  db.prepare("INSERT OR IGNORE INTO _health VALUES (1)").run();
  const row = db.prepare("SELECT id FROM _health LIMIT 1").get();
  db.close();
  if (row) {
    console.log("[OK] better-sqlite3 is working");
  }
} catch (err) {
  console.error("[FAIL] better-sqlite3 is NOT working");
  console.error("  Run: pnpm rebuild");
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}