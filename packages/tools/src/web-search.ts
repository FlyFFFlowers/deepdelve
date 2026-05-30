import type { ToolDefinition, ToolResult } from "./types.js";

export const webSearchTool: ToolDefinition = {
  name: "web_search",
  description: "Search the web for information on a given query",
  parameters: {
    type: "object",
    properties: {
      query: { type: "string", description: "The search query" },
    },
    required: ["query"],
  },
  execute: async (args) => {
    const query = args.query as string;
    if (!query) {
      return { success: false, data: "", error: "Missing query parameter" };
    }

    try {
      const results = await searchWeb(query);
      return {
        success: true,
        data: JSON.stringify(results),
      };
    } catch (error) {
      return {
        success: false,
        data: "",
        error: `Search failed: ${error instanceof Error ? error.message : "Unknown error"}`,
      };
    }
  },
};

interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

export async function searchWeb(query: string): Promise<SearchResult[]> {
  const searchApiKey = process.env.SEARCH_API_KEY || "";
  const searchEngine = process.env.SEARCH_ENGINE || "duckduckgo";

  switch (searchEngine) {
    case "tavily":
      return searchTavily(query, searchApiKey);
    case "serpapi":
      return searchSerpApi(query, searchApiKey);
    case "brave":
      return searchBrave(query, searchApiKey);
    case "bing":
      return searchBing(query);
    case "duckduckgo":
      return searchDuckDuckGo(query);
    default:
      return searchBing(query);
  }
}

async function searchTavily(
  query: string,
  apiKey: string,
): Promise<SearchResult[]> {
  const response = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      search_depth: "basic",
      max_results: 5,
    }),
  });

  if (!response.ok) {
    throw new Error(`Tavily API error: ${response.status}`);
  }

  const data = (await response.json()) as {
    results?: { title: string; url: string; content: string }[];
  };

  return (data.results || []).map((r) => ({
    title: r.title,
    url: r.url,
    snippet: r.content.slice(0, 300),
  }));
}

async function searchSerpApi(
  query: string,
  apiKey: string,
): Promise<SearchResult[]> {
  const url = `https://serpapi.com/search?q=${encodeURIComponent(query)}&api_key=${apiKey}&engine=google`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`SerpAPI error: ${response.status}`);
  }

  const data = (await response.json()) as {
    organic_results?: { title: string; link: string; snippet: string }[];
  };

  return (data.organic_results || []).map((r) => ({
    title: r.title,
    url: r.link,
    snippet: r.snippet || "",
  }));
}

async function searchBrave(
  query: string,
  apiKey: string,
): Promise<SearchResult[]> {
  const response = await fetch(
    `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}`,
    {
      headers: {
        Accept: "application/json",
        "Accept-Encoding": "gzip",
        "X-Subscription-Token": apiKey,
      },
    },
  );

  if (!response.ok) {
    throw new Error(`Brave API error: ${response.status}`);
  }

  const data = (await response.json()) as {
    web?: { results?: { title: string; url: string; description: string }[] };
  };

  return (data.web?.results || []).map((r) => ({
    title: r.title,
    url: r.url,
    snippet: r.description || "",
  }));
}

async function searchBing(query: string): Promise<SearchResult[]> {
  const url = `https://www.bing.com/search?format=rss&q=${encodeURIComponent(query)}`;
  const response = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    },
  });

  if (!response.ok) {
    return [];
  }

  const xml = await response.text();
  const { load } = await import("cheerio");
  const $ = load(xml, { xmlMode: true });

  const results: SearchResult[] = [];

  $("item").each((_, el) => {
    const title = $(el).find("title").first().text().trim();
    const url = $(el).find("link").first().text().trim();
    const snippet = $(el).find("description").first().text().trim();

    if (title && isSearchResultUrl(url)) {
      results.push({ title, url, snippet });
    }
  });

  if (results.length === 0) {
    return [];
  }

  return results.slice(0, 5);
}

function isSearchResultUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;

    return !/(^|\.)bing\.com$/i.test(parsed.hostname);
  } catch {
    return false;
  }
}

async function searchDuckDuckGo(query: string): Promise<SearchResult[]> {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const response = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    },
  });

  if (!response.ok) {
    return [];
  }

  const html = await response.text();
  const { load } = await import("cheerio");
  const $ = load(html);

  const results: SearchResult[] = [];
  $(".result").each((_, el) => {
    const linkEl = $(el).find(".result__a").first();
    const title = $(el).find(".result__title").text().trim() || linkEl.text().trim();
    const snippet = $(el).find(".result__snippet").text().trim();
    const displayUrl = $(el).find(".result__url").text().trim();
    const url = normalizeDuckDuckGoUrl(linkEl.attr("href") || displayUrl);

    if (title && url) {
      results.push({ title, url, snippet });
    }
  });

  if (results.length === 0) {
    return [];
  }

  return results.slice(0, 5);
}

function normalizeDuckDuckGoUrl(rawUrl: string): string {
  if (!rawUrl) return "";

  try {
    const parsed = new URL(rawUrl, "https://duckduckgo.com");
    const uddg = parsed.searchParams.get("uddg");
    if (uddg) return decodeURIComponent(uddg);

    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    // Ignore malformed result URLs.
  }

  return "";
}
