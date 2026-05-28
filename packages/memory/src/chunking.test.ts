import { describe, expect, it } from "vitest";
import { chunkText } from "./chunking.js";

describe("chunkText", () => {
  it("splits text with overlap", () => {
    const chunks = chunkText("a".repeat(2500), { chunkSize: 1000, overlap: 200 });

    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks[1]?.content.length).toBeGreaterThan(0);
    expect(chunks[0]?.content.slice(-200)).toBe(chunks[1]?.content.slice(0, 200));
  });

  it("removes empty chunks", () => {
    expect(chunkText("   \n\n  ")).toEqual([]);
  });

  it("is deterministic for the same input", () => {
    const input = "First paragraph.\n\nSecond paragraph with extra    spaces.".repeat(50);

    expect(chunkText(input)).toEqual(chunkText(input));
  });
});
