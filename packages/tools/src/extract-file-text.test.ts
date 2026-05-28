import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { extractFileText } from "./extract-file-text.js";

describe("extractFileText", () => {
  it("reads markdown as text", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "deepdelve-tools-"));
    const filePath = path.join(dir, "test.md");

    await writeFile(filePath, "# Heading\n\nBody text");

    const text = await extractFileText(filePath);

    expect(text.length).toBeGreaterThan(0);
    expect(text).toContain("Heading");
  });

  it("reads txt as plain text", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "deepdelve-tools-"));
    const filePath = path.join(dir, "test.txt");

    await writeFile(filePath, "plain text content");

    await expect(extractFileText(filePath)).resolves.toContain("plain text content");
  });

  it("rejects unsupported binary input", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "deepdelve-tools-"));
    const filePath = path.join(dir, "test.pdf");

    await writeFile(filePath, Buffer.from([0x25, 0x50, 0x44, 0x46]));

    await expect(extractFileText(filePath)).rejects.toThrow(/pdf/i);
  });
});
