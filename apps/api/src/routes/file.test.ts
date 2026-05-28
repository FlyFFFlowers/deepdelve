import express from "express";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "../db/database.js";
import fileRouter from "./file.js";

function createTestApp() {
  const app = express();
  app.use("/api/files", fileRouter);
  return app;
}

describe("file upload route", () => {
  let tempDir: string | undefined;

  afterEach(async () => {
    closeDb();
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
      tempDir = undefined;
    }
  });

  it("stores uploaded files and indexes knowledge chunks", async () => {
    tempDir = await mkdtemp(path.join(tmpdir(), "deepdelve-api-"));
    const uploadDir = path.join(tempDir, "uploads");
    const dbPath = path.join(tempDir, "agent.db");
    const sourceFile = path.join(tempDir, "notes.md");

    await mkdir(uploadDir, { recursive: true });
    await writeFile(sourceFile, "# Notes\n\nImportant retrieved fact from the file.");

    process.env.DB_PATH = dbPath;
    process.env.UPLOAD_DIR = uploadDir;

    const app = createTestApp();
    const response = await request(app).post("/api/files/upload").attach("file", sourceFile);

    expect(response.status).toBe(201);

    const db = getDb();
    const fileRow = db.prepare("SELECT * FROM files WHERE id = ?").get(response.body.id) as { original_name: string } | undefined;
    const chunkRows = db.prepare("SELECT * FROM knowledge_chunks WHERE file_id = ?").all(response.body.id) as { source_type: string }[];

    expect(fileRow?.original_name).toBe("notes.md");
    expect(chunkRows.length).toBeGreaterThan(0);
    expect(chunkRows.every((row) => row.source_type === "file")).toBe(true);
  });
});
