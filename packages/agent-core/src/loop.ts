import type {
  AgentContext,
  AgentStep,
  ResearchReport,
  RetrievedContextChunk,
  Source,
  StatusCallback,
  StepCallback,
  UploadedFile,
} from "./types.js";
import { getConfig } from "./config.js";
import { prefersChinese } from "./language.js";
import { plan } from "./planner.js";
import { analyze, writeReport } from "./writer.js";

export interface AgentDependencies {
  webSearch: (query: string) => Promise<{ title: string; url: string; snippet: string }[]>;
  fetchUrl: (url: string) => Promise<string>;
  readFile: (path: string) => Promise<string>;
  indexSource?: (input: {
    taskId?: string;
    sourceType: "web" | "file";
    title: string;
    sourceUrl?: string;
    content: string;
  }) => Promise<void>;
  retrieveContext?: (input: {
    taskId?: string;
    query: string;
    topK?: number;
  }) => Promise<RetrievedContextChunk[]>;
}

export async function runAgent(
  goal: string,
  deps: AgentDependencies,
  files?: UploadedFile[],
  onStatus?: StatusCallback,
  onStep?: StepCallback,
  taskId?: string,
): Promise<ResearchReport> {
  const config = getConfig();
  const ctx: AgentContext = {
    goal,
    files: files || [],
    steps: [],
    sources: [],
    totalTokens: 0,
    collectedContent: [],
  };

  try {
    // Step 1: Planning
    onStatus?.("planning", "Analyzing the research question and creating a plan...");
    onStep?.({ type: "write", content: `Starting task: ${goal}` });
    const planResult = await plan(goal, files);
    ctx.plan = planResult;
    onStep?.({
      type: "plan",
      thought: planResult.overallApproach,
      content: JSON.stringify(planResult.subQuestions),
    });
    onStep?.({
      type: "write",
      content: `Planner created ${planResult.subQuestions.length} sub-questions and overall approach: ${planResult.overallApproach}`,
    });

    // Step 2: Search and collect
    onStatus?.("searching", `Searching for information across ${planResult.subQuestions.length} sub-questions...`);

    const allQueries: string[] = [];
    for (const sq of planResult.subQuestions) {
      if (Array.isArray(sq.searchQueries) && sq.searchQueries.length > 0) {
        allQueries.push(...sq.searchQueries);
        continue;
      }

      allQueries.push(sq.question || goal);
    }

    const seenUrls = new Set<string>();
    let stepCount = 0;

    for (const query of allQueries) {
      if (stepCount >= config.maxSteps) break;
      if (ctx.totalTokens >= config.maxTotalTokens) break;

      try {
        onStep?.({ type: "write", content: `Searching web for query: ${query}` });
        onStep?.({ type: "tool_call", toolCall: { name: "web_search", args: { query } } });

        const results = await deps.webSearch(query);
        const topResults = results
          .filter((result) => isRelevantSearchResult(query, result))
          .slice(0, config.maxSearchResults);
        onStep?.({
          type: "write",
          content: topResults.length > 0
            ? `Search returned ${topResults.length} results: ${topResults.map((result) => result.url).join(", ")}`
            : `Search returned no results for query: ${query}`,
        });

        for (const result of topResults) {
          if (stepCount >= config.maxSteps) break;
          if (seenUrls.has(result.url)) continue;
          seenUrls.add(result.url);

          try {
            onStep?.({
              type: "tool_call",
              toolCall: { name: "fetch_url", args: { url: result.url } },
            });

            const content = await deps.fetchUrl(result.url);
            if (!content.trim()) {
              onStep?.({
                type: "write",
                content: `Skipping empty page content from ${result.url}`,
              });
              continue;
            }

            onStep?.({
              type: "write",
              content: `Fetched ${result.url} with ${content.length} characters of content`,
            });

            ctx.sources.push({
              title: result.title,
              url: result.url,
              snippet: result.snippet,
            });

            // 索引到向量存储，后续由 retrieveContext 统一召回
            if (deps.indexSource) {
              try {
                await deps.indexSource({
                  taskId,
                  sourceType: "web",
                  title: result.title,
                  sourceUrl: result.url,
                  content,
                });
                onStep?.({
                  type: "write",
                  content: `Indexed web source for retrieval: ${result.title}`,
                });
              } catch (error) {
                onStep?.({
                  type: "error",
                  content: `Failed to index source for retrieval: ${result.url} (${formatErrorMessage(error)})`,
                });
                // 索引失败时保留原文作为 fallback
                ctx.collectedContent.push([
                  `[Web Source - Index Failed]`,
                  `Title: ${result.title}`,
                  `URL: ${result.url}`,
                  `Content:`,
                  content.slice(0, 4000),
                ].join("\n"));
              }
            } else {
              // 无索引能力时保留原文
              ctx.collectedContent.push([
                `[Web Source]`,
                `Title: ${result.title}`,
                `URL: ${result.url}`,
                `Content:`,
                content.slice(0, 4000),
              ].join("\n"));
            }

            stepCount++;
          } catch (error) {
            onStep?.({
              type: "error",
              content: `Failed to fetch: ${result.url} (${formatErrorMessage(error)})`,
            });
          }
        }
      } catch {
        onStep?.({
          type: "error",
          content: `Search failed for query: ${query}`,
        });
      }

      stepCount++;
    }

    // Step 3: Read uploaded files
    for (const file of ctx.files) {
      try {
        onStep?.({ type: "write", content: `Reading uploaded file: ${file.name}` });
        onStep?.({
          type: "tool_call",
          toolCall: { name: "read_file", args: { path: file.path } },
        });

        const content = await deps.readFile(file.path);
        onStep?.({
          type: "write",
          content: `Loaded file ${file.name} with ${content.length} characters`,
        });

        ctx.sources.push({
          title: `[File] ${file.name}`,
          url: "",
          snippet: content.slice(0, 200),
        });

        // 索引到向量存储，后续由 retrieveContext 统一召回
        if (deps.indexSource) {
          try {
            await deps.indexSource({
              taskId,
              sourceType: "file",
              title: file.name,
              content,
            });
            onStep?.({
              type: "write",
              content: `Indexed file for retrieval: ${file.name}`,
            });
          } catch (error) {
            onStep?.({
              type: "error",
              content: `Failed to index file for retrieval: ${file.name} (${formatErrorMessage(error)})`,
            });
            // 索引失败时保留原文作为 fallback
            ctx.collectedContent.push([
              `[File Source - Index Failed]`,
              `Title: ${file.name}`,
              `Path: ${file.path}`,
              `Content:`,
              content.slice(0, 4000),
            ].join("\n"));
          }
        } else {
          // 无索引能力时保留原文
          ctx.collectedContent.push([
            `[File Source]`,
            `Title: ${file.name}`,
            `Path: ${file.path}`,
            `Content:`,
            content.slice(0, 4000),
          ].join("\n"));
        }
      } catch {
        onStep?.({
          type: "error",
          content: `Failed to read file: ${file.name}`,
        });
      }
    }

    onStep?.({ type: "write", content: `Collected ${ctx.collectedContent.length} raw context documents before retrieval` });
    const retrievedChunks = await retrieveContextSafely(deps, taskId, goal, onStep);
    onStep?.({ type: "write", content: `Retrieved ${retrievedChunks.length} context chunks from vector store` });

    if (retrievedChunks.length > 0) {
      const seenRetrieved = new Set<string>();
      ctx.collectedContent = retrievedChunks
        .filter((chunk) => {
          const key = `${chunk.url || chunk.title}:${chunk.content}`;
          if (seenRetrieved.has(key)) {
            return false;
          }
          seenRetrieved.add(key);
          return true;
        })
        .map(formatRetrievedChunk);
      onStep?.({ type: "write", content: `Using ${ctx.collectedContent.length} deduplicated retrieved chunks for analysis` });
    } else {
      onStep?.({ type: "write", content: `No retrieved chunks found, falling back to ${ctx.collectedContent.length} collected source documents` });
      if (ctx.collectedContent.length > 0) {
        ctx.collectedContent.unshift(
          "[Evidence Notice]\nVector retrieval returned no chunks. Treat the collected source documents as broad raw evidence and mark unsupported claims with [信息不足].",
        );
      }
    }

    // Step 4: Analyze
    onStatus?.("analyzing", "Analyzing collected information...");
    onStep?.({ type: "write", content: `Sending ${ctx.collectedContent.length} context documents to analysis model` });
    const sections = await analyze(
      goal,
      ctx.plan.subQuestions,
      ctx.collectedContent,
    );
    onStep?.({ type: "write", content: `Analysis model returned ${sections.length} sections` });

    // Step 5: Write report
    onStatus?.("writing", "Generating the final report...");
    onStep?.({ type: "write", content: `Generating final report from ${sections.length} sections and ${ctx.sources.length} sources` });
    const report = await writeReport(goal, sections, ctx.sources);
    onStep?.({ type: "write", content: `Final report generation completed with ${report.length} characters` });

    onStatus?.("done", "Report complete!");

    return {
      title: goal.slice(0, 100),
      summary: sections[0]?.content?.slice(0, 200) || "",
      sections,
      sources: ctx.sources,
      markdown: report,
      generatedAt: new Date().toISOString(),
      tokenUsage: ctx.totalTokens,
    };
  } catch (error) {
    onStatus?.("failed", `Task failed: ${error instanceof Error ? error.message : "Unknown error"}`);
    // Return partial results if available
    return {
      title: goal.slice(0, 100),
      summary: `Analysis failed: ${error instanceof Error ? error.message : "Unknown error"}`,
      sections: [],
      sources: ctx.sources,
      generatedAt: new Date().toISOString(),
      tokenUsage: ctx.totalTokens,
    };
  }
}

function formatRetrievedChunk(chunk: RetrievedContextChunk): string {
  return [
    `[Retrieved Source]`,
    `Type: ${chunk.sourceType}`,
    `Title: ${chunk.title}`,
    `URL: ${chunk.url}`,
    `Score: ${chunk.score.toFixed(2)}`,
    `Content:`,
    chunk.content,
  ].join("\n");
}

async function retrieveContextSafely(
  deps: AgentDependencies,
  taskId: string | undefined,
  goal: string,
  onStep?: StepCallback,
): Promise<RetrievedContextChunk[]> {
  try {
    return await deps.retrieveContext?.({ taskId, query: goal, topK: 8 }) ?? [];
  } catch (error) {
    onStep?.({
      type: "error",
      content: `Failed to retrieve context from vector store (${formatErrorMessage(error)})`,
    });
    return [];
  }
}

function formatErrorMessage(error: unknown): string {
  return error instanceof Error && error.message.trim().length > 0
    ? error.message
    : "Unknown error";
}

function isRelevantSearchResult(
  query: string,
  result: { title: string; url: string; snippet: string },
): boolean {
  const haystack = `${result.title} ${result.snippet} ${result.url}`.toLowerCase();
  const originalHaystack = `${result.title}${result.snippet}${result.url}`;
  const queryTerms = extractQueryTerms(query);
  const score = scoreSearchResult(queryTerms, result);

  if (queryTerms.length > 0 && score <= 0 && !queryTerms.some((term) => haystack.includes(term.toLowerCase()))) {
    return false;
  }

  if (queryTerms.length >= 2 && score < -1) {
    return false;
  }

  if (prefersChinese(query)) {
    const chineseTerms = extractChineseTerms(query);
    if (chineseTerms.length > 0 && /[\u4e00-\u9fff]/.test(originalHaystack) && score <= 0 && !chineseTerms.some((term) => haystack.includes(term.toLowerCase()))) {
      return false;
    }
  }

  if (/(signin|sign in|login|log in|account|office 365)/i.test(haystack)) {
    if (queryTerms.length === 0 || !queryTerms.some((term) => haystack.includes(term.toLowerCase()))) {
      return false;
    }
  }

  return true;
}

function scoreSearchResult(
  queryTerms: string[],
  result: { title: string; url: string; snippet: string },
): number {
  const title = result.title.toLowerCase();
  const snippet = result.snippet.toLowerCase();
  const url = result.url.toLowerCase();
  const hostname = getHostname(result.url);
  let score = 0;

  for (const term of queryTerms) {
    const normalizedTerm = term.toLowerCase();
    if (title.includes(normalizedTerm)) score += 2;
    if (snippet.includes(normalizedTerm)) score += 1;
    if (url.includes(normalizedTerm)) score += 1;
  }

  if (isGenericLandingPage(result.url) && score < 4) {
    score -= 2;
  }

  if (hostname && GENERIC_SOURCE_HOSTS.has(hostname) && score < 4) {
    score -= 1;
  }

  return score;
}

function getHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

function isGenericLandingPage(url: string): boolean {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/\/+$/, "");
    return path === "" || path === "/";
  } catch {
    return false;
  }
}

function extractQueryTerms(query: string): string[] {
  const chineseTerms = extractChineseTerms(query);
  const latinTerms = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((term) => term.length >= 3 && !SEARCH_STOP_WORDS.has(term));

  return Array.from(new Set([...chineseTerms, ...latinTerms]));
}

function extractChineseTerms(query: string): string[] {
  const matches = query.match(/[\u4e00-\u9fff]{2,}/g) || [];
  const expandedTerms = new Set<string>();

  for (const match of matches) {
    expandedTerms.add(match);

    if (match.length > 4) {
      for (let i = 0; i < match.length - 1; i += 2) {
        const chunk = match.slice(i, i + 2);
        if (chunk.length === 2) {
          expandedTerms.add(chunk);
        }
      }
    }
  }

  return Array.from(expandedTerms);
}

const SEARCH_STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "into",
  "about",
]);

const GENERIC_SOURCE_HOSTS = new Set([
  "github.com",
  "play.google.com",
  "gov.cn",
]);
