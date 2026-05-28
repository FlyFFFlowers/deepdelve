import { beforeEach, describe, expect, it, vi } from "vitest";

const planMock = vi.fn();
const analyzeMock = vi.fn();
const writeReportMock = vi.fn();

vi.mock("./planner.js", () => ({
  plan: planMock,
}));

vi.mock("./writer.js", () => ({
  analyze: analyzeMock,
  writeReport: writeReportMock,
}));

describe("runAgent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("indexes fetched web content before analysis", async () => {
    const { runAgent } = await import("./loop.js");

    planMock.mockResolvedValue({
      overallApproach: "test approach",
      subQuestions: [{ question: "sub question", searchQueries: ["test query"] }],
    });
    analyzeMock.mockResolvedValue([{ heading: "Analysis", content: "analysis" }]);
    writeReportMock.mockResolvedValue("# Report");

    const indexSource = vi.fn(async () => undefined);

    await runAgent(
      "research goal",
      {
        webSearch: async () => [{ title: "Example", url: "https://example.com", snippet: "snippet" }],
        fetchUrl: async () => "full fetched content",
        readFile: async () => "",
        indexSource,
      } as never,
      [],
    );

    expect(indexSource).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceType: "web",
        sourceUrl: "https://example.com",
      }),
    );
  });

  it("passes retrieved chunks into analyze instead of full source dumps", async () => {
    const { runAgent } = await import("./loop.js");

    planMock.mockResolvedValue({
      overallApproach: "test approach",
      subQuestions: [{ question: "sub question", searchQueries: ["test query"] }],
    });
    analyzeMock.mockResolvedValue([{ heading: "Analysis", content: "analysis" }]);
    writeReportMock.mockResolvedValue("# Report");

    await runAgent(
      "research goal",
      {
        webSearch: async () => [{ title: "Example", url: "https://example.com", snippet: "snippet" }],
        fetchUrl: async () => "full 5000-char source dump",
        readFile: async () => "full file content",
        retrieveContext: async () => [
          {
            title: "Example",
            url: "https://example.com",
            content: "retrieved chunk one",
            score: 0.95,
            sourceType: "web",
          },
        ],
      } as never,
      [{ name: "notes.md", path: "C:/tmp/notes.md", content: "full file content" }],
    );

    expect(analyzeMock).toHaveBeenCalled();
    const analyzeInput = analyzeMock.mock.calls.at(-1)?.[2]?.join("\n") ?? "";

    expect(analyzeInput).toContain("retrieved chunk one");
    expect(analyzeInput).not.toContain("full 5000-char source dump");
  });
});
