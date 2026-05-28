import { describe, expect, it } from "vitest";
import { getDb } from "./database.js";

describe("database schema", () => {
  it("creates task_files and knowledge_chunks tables", () => {
    const db = getDb();
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[];

    expect(tables.some((table) => table.name === "task_files")).toBe(true);
    expect(tables.some((table) => table.name === "knowledge_chunks")).toBe(true);
  });
});
