import { readFile } from "node:fs/promises";
import path from "node:path";

const SUPPORTED_TEXT_EXTENSIONS = new Set([".txt", ".md", ".markdown"]);

export async function extractFileText(filePath: string): Promise<string> {
  const extension = path.extname(filePath).toLowerCase();

  if (SUPPORTED_TEXT_EXTENSIONS.has(extension)) {
    const content = await readFile(filePath, "utf-8");
    return content.slice(0, 50000);
  }

  if (extension === ".pdf") {
    throw new Error("PDF text extraction is not supported yet. Please upload a .txt or Markdown file.");
  }

  throw new Error(`Unsupported file type: ${extension || "unknown"}`);
}
