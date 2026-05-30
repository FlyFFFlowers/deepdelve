import { afterEach, describe, expect, it, vi } from "vitest";
import { searchWeb } from "./web-search.js";

describe("searchWeb", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("extracts Bing results from HTML result blocks", async () => {
    vi.stubEnv("SEARCH_ENGINE", "bing");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(`
        <ol id="b_results">
          <li class="b_algo">
            <h2><a href="https://example.com/market">AI Code Assistant Market Report</a></h2>
            <div class="b_caption"><p>Market size and adoption data for AI coding assistants.</p></div>
          </li>
        </ol>
      `)),
    );

    await expect(searchWeb("software market report")).resolves.toEqual([
      {
        title: "AI Code Assistant Market Report",
        url: "https://example.com/market",
        snippet: "Market size and adoption data for AI coding assistants.",
      },
    ]);
  });

  it("extracts Bing results from RSS items", async () => {
    vi.stubEnv("SEARCH_ENGINE", "bing");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(`
        <?xml version="1.0" encoding="utf-8" ?>
        <rss version="2.0"><channel>
          <link>https://www.bing.com/search?q=test</link>
          <item>
            <title>Market Report</title>
            <link>https://example.com/report</link>
            <description>AI coding agent market data</description>
          </item>
        </channel></rss>
      `)),
    );

    await expect(searchWeb("software market")).resolves.toEqual([
      {
        title: "Market Report",
        url: "https://example.com/report",
        snippet: "AI coding agent market data",
      },
    ]);
  });

  it("uses Bing by default", async () => {
    const fetchMock = vi.fn(async () => new Response(`
      <?xml version="1.0" encoding="utf-8" ?>
      <rss version="2.0"><channel>
        <item>
          <title>Default Search Result</title>
          <link>https://example.com/default</link>
          <description>Default search data</description>
        </item>
      </channel></rss>
    `));
    vi.stubGlobal("fetch", fetchMock);

    await searchWeb("default search");

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("https://www.bing.com/search"),
      expect.any(Object),
    );
  });

  it("adds trusted fallback sources for AI coding tool market queries", async () => {
    vi.stubEnv("SEARCH_ENGINE", "bing");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(`
        <ol id="b_results">
          <li class="b_algo">
            <h2><a href="https://openai.com/">OpenAI</a></h2>
            <div class="b_caption"><p>General AI homepage.</p></div>
          </li>
        </ol>
      `)),
    );

    const results = await searchWeb("AI编码代理 市场规模");

    expect(results[0]).toEqual(expect.objectContaining({
      title: "Stack Overflow Developer Survey 2024 - AI",
      url: "https://survey.stackoverflow.co/2024/ai/",
    }));
  });

  it("extracts real DuckDuckGo result urls from redirect links", async () => {
    vi.stubEnv("SEARCH_ENGINE", "duckduckgo");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(`
        <div class="result">
          <a class="result__a" href="/l/?kh=-1&uddg=https%3A%2F%2Fexample.com%2Fresearch%3Fa%3D1">Report</a>
          <a class="result__snippet">Market data</a>
          <span class="result__url">example.com/research</span>
        </div>
      `)),
    );

    await expect(searchWeb("software market")).resolves.toEqual([
      {
        title: "Report",
        url: "https://example.com/research?a=1",
        snippet: "Market data",
      },
    ]);
  });
});
