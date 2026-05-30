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
        webSearch: async () => [{ title: "Test query example", url: "https://example.com", snippet: "snippet" }],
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

  it("passes fetched source content into analyze when retrieval is unavailable", async () => {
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
        webSearch: async () => [{ title: "Test query example", url: "https://example.com", snippet: "snippet" }],
        fetchUrl: async () => "full fetched content",
        readFile: async () => "",
      } as never,
      [],
    );

    expect(analyzeMock).toHaveBeenCalled();
    const analyzeInput = analyzeMock.mock.calls.at(-1)?.[2]?.join("\n") ?? "";

    expect(analyzeInput).toContain("full fetched content");
    expect(analyzeInput).toContain("https://example.com");
  });

  it("keeps fetched source content when indexing fails", async () => {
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
        webSearch: async () => [{ title: "Test query example", url: "https://example.com", snippet: "snippet" }],
        fetchUrl: async () => "full fetched content",
        readFile: async () => "",
        indexSource: async () => {
          throw new Error("index unavailable");
        },
      } as never,
      [],
    );

    expect(analyzeMock).toHaveBeenCalled();
    const analyzeInput = analyzeMock.mock.calls.at(-1)?.[2]?.join("\n") ?? "";

    expect(analyzeInput).toContain("full fetched content");
    expect(analyzeInput).toContain("https://example.com");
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
        webSearch: async () => [{ title: "Test query example", url: "https://example.com", snippet: "snippet" }],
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

  it("falls back to the sub-question text when searchQueries is missing", async () => {
    const { runAgent } = await import("./loop.js");

    planMock.mockResolvedValue({
      overallApproach: "test approach",
      subQuestions: [{ question: "fallback query" }],
    });
    analyzeMock.mockResolvedValue([{ heading: "Analysis", content: "analysis" }]);
    writeReportMock.mockResolvedValue("# Report");

    const webSearch = vi.fn(async () => []);

    const report = await runAgent(
      "research goal",
      {
        webSearch,
        fetchUrl: async () => "",
        readFile: async () => "",
      } as never,
      [],
    );

    expect(webSearch).toHaveBeenCalledWith("fallback query");
    expect(report.summary).toBe("analysis");
  });

  it("returns the final markdown generated by writeReport", async () => {
    const { runAgent } = await import("./loop.js");

    planMock.mockResolvedValue({
      overallApproach: "test approach",
      subQuestions: [{ question: "sub question", searchQueries: ["test query"] }],
    });
    analyzeMock.mockResolvedValue([]);
    writeReportMock.mockResolvedValue("# Final Report\n\nGenerated body");

    const report = await runAgent(
      "research goal",
      {
        webSearch: async () => [],
        fetchUrl: async () => "",
        readFile: async () => "",
      } as never,
      [],
    );

    expect(report.markdown).toBe("# Final Report\n\nGenerated body");
  });

  it("filters irrelevant english login results for Chinese queries", async () => {
    const { runAgent } = await import("./loop.js");

    planMock.mockResolvedValue({
      overallApproach: "中文分析",
      subQuestions: [{ question: "用法", searchQueries: ["虽然但是 用法 例句"] }],
    });
    analyzeMock.mockResolvedValue([{ heading: "分析", content: "内容" }]);
    writeReportMock.mockResolvedValue("# 报告");

    const fetchUrl = vi.fn(async (url: string) => (url.includes("example.cn") ? "中文内容" : ""));

    await runAgent(
      "虽然但是",
      {
        webSearch: async () => [
          { title: "Microsoft account | Sign In", url: "https://account.microsoft.com/account", snippet: "Sign in" },
          { title: "虽然但是的用法", url: "https://example.cn/grammar", snippet: "虽然但是 用法 例句" },
        ],
        fetchUrl,
        readFile: async () => "",
      } as never,
      [],
    );

    expect(fetchUrl).toHaveBeenCalledTimes(1);
    expect(fetchUrl).toHaveBeenCalledWith("https://example.cn/grammar");
  });

  it("filters unrelated search results that do not match query terms", async () => {
    const { runAgent } = await import("./loop.js");

    planMock.mockResolvedValue({
      overallApproach: "中文分析",
      subQuestions: [{ question: "市场", searchQueries: ["AI编码代理 用户痛点"] }],
    });
    analyzeMock.mockResolvedValue([{ heading: "分析", content: "内容" }]);
    writeReportMock.mockResolvedValue("# 报告");

    const fetchUrl = vi.fn(async () => "正文");

    await runAgent(
      "AI编码代理",
      {
        webSearch: async () => [
          { title: "Kosovo homework answer", url: "https://www.chegg.com/homework-help/question", snippet: "peace support operations" },
          { title: "AI编码代理用户痛点分析", url: "https://example.cn/ai-coding-agent", snippet: "AI编码代理 用户痛点" },
        ],
        fetchUrl,
        readFile: async () => "",
      } as never,
      [],
    );

    expect(fetchUrl).toHaveBeenCalledTimes(1);
    expect(fetchUrl).toHaveBeenCalledWith("https://example.cn/ai-coding-agent");
  });

  it("filters generic landing pages when stronger evidence is required", async () => {
    const { runAgent } = await import("./loop.js");

    planMock.mockResolvedValue({
      overallApproach: "中文分析",
      subQuestions: [{ question: "市场", searchQueries: ["GitHub Copilot 市场份额 中国"] }],
    });
    analyzeMock.mockResolvedValue([{ heading: "分析", content: "内容" }]);
    writeReportMock.mockResolvedValue("# 报告");

    const fetchUrl = vi.fn(async () => "正文");

    await runAgent(
      "AI coding agent 市场机会",
      {
        webSearch: async () => [
          { title: "GitHub", url: "https://github.com/", snippet: "Build software better, together." },
          { title: "GitHub Copilot 中国市场分析", url: "https://example.cn/copilot-market", snippet: "GitHub Copilot 市场份额 中国 开发者" },
        ],
        fetchUrl,
        readFile: async () => "",
      } as never,
      [],
    );

    expect(fetchUrl).toHaveBeenCalledTimes(1);
    expect(fetchUrl).toHaveBeenCalledWith("https://example.cn/copilot-market");
  });
});
