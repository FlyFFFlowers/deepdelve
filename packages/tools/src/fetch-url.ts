import type { ToolDefinition, ToolResult } from "./types.js";

export const fetchUrlTool: ToolDefinition = {
  name: "fetch_url",
  description: "Fetch and extract text content from a URL",
  parameters: {
    type: "object",
    properties: {
      url: { type: "string", description: "The URL to fetch" },
    },
    required: ["url"],
  },
  execute: async (args) => {
    const url = args.url as string;
    if (!url) {
      return { success: false, data: "", error: "Missing url parameter" };
    }

    try {
      const content = await fetchUrlContent(url);
      return { success: true, data: content };
    } catch (error) {
      return {
        success: false,
        data: "",
        error: `Fetch failed: ${error instanceof Error ? error.message : "Unknown error"}`,
      };
    }
  },
};

export async function fetchUrlContent(url: string): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const html = await response.text();
    return await extractText(html);
  } finally {
    clearTimeout(timeout);
  }
}

async function extractText(html: string): Promise<string> {
  const { load } = await import("cheerio");
  const $ = load(html);

  // Remove non-content elements
  $("script, style, nav, footer, header, iframe, noscript").remove();

  // Get main content
  const main = $("main, article, .content, .post-content, .article-content");
  if (main.length > 0) {
    return main.text().replace(/\s+/g, " ").trim().slice(0, 5000);
  }

  // Fallback to body text
  const body = $("body").text().replace(/\s+/g, " ").trim();
  return body.slice(0, 5000);
}
