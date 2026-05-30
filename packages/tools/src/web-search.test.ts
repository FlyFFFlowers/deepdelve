import { afterEach, describe, expect, it, vi } from "vitest";
import { searchWeb } from "./web-search.js";

describe("searchWeb", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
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

    await expect(searchWeb("AI coding agent market")).resolves.toEqual([
      {
        title: "Market Report",
        url: "https://example.com/report",
        snippet: "AI coding agent market data",
      },
    ]);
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

    await expect(searchWeb("AI coding agent market")).resolves.toEqual([
      {
        title: "Report",
        url: "https://example.com/research?a=1",
        snippet: "Market data",
      },
    ]);
  });
});
