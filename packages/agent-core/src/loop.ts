import type {
  AgentContext,
  AgentStep,
  ResearchReport,
  Source,
  StatusCallback,
  StepCallback,
  UploadedFile,
} from "./types.js";
import { getConfig } from "./config.js";
import { plan } from "./planner.js";
import { analyze, writeReport } from "./writer.js";

export interface AgentDependencies {
  webSearch: (query: string) => Promise<{ title: string; url: string; snippet: string }[]>;
  fetchUrl: (url: string) => Promise<string>;
  readFile: (path: string) => Promise<string>;
}

export async function runAgent(
  goal: string,
  deps: AgentDependencies,
  files?: UploadedFile[],
  onStatus?: StatusCallback,
  onStep?: StepCallback,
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
    const planResult = await plan(goal, files);
    ctx.plan = planResult;
    onStep?.({
      type: "plan",
      thought: planResult.overallApproach,
      content: JSON.stringify(planResult.subQuestions),
    });

    // Step 2: Search and collect
    onStatus?.("searching", `Searching for information across ${planResult.subQuestions.length} sub-questions...`);

    const allQueries: string[] = [];
    for (const sq of planResult.subQuestions) {
      allQueries.push(...sq.searchQueries);
    }

    const seenUrls = new Set<string>();
    let stepCount = 0;

    for (const query of allQueries) {
      if (stepCount >= config.maxSteps) break;
      if (ctx.totalTokens >= config.maxTotalTokens) break;

      try {
        onStep?.({ type: "tool_call", toolCall: { name: "web_search", args: { query } } });

        const results = await deps.webSearch(query);
        const topResults = results.slice(0, config.maxSearchResults);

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
            ctx.collectedContent.push(`Source: ${result.title} (${result.url})\n${content.slice(0, 3000)}`);

            ctx.sources.push({
              title: result.title,
              url: result.url,
              snippet: result.snippet,
            });

            stepCount++;
          } catch {
            onStep?.({
              type: "error",
              content: `Failed to fetch: ${result.url}`,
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
        onStep?.({
          type: "tool_call",
          toolCall: { name: "read_file", args: { path: file.path } },
        });

        const content = await deps.readFile(file.path);
        ctx.collectedContent.push(`File: ${file.name}\n${content.slice(0, 5000)}`);

        ctx.sources.push({
          title: `[File] ${file.name}`,
          url: "",
          snippet: content.slice(0, 200),
        });
      } catch {
        onStep?.({
          type: "error",
          content: `Failed to read file: ${file.name}`,
        });
      }
    }

    // Step 4: Analyze
    onStatus?.("analyzing", "Analyzing collected information...");
    const sections = await analyze(
      goal,
      ctx.plan.subQuestions,
      ctx.collectedContent,
    );

    // Step 5: Write report
    onStatus?.("writing", "Generating the final report...");
    const report = await writeReport(goal, sections, ctx.sources);

    onStatus?.("done", "Report complete!");

    return {
      title: goal.slice(0, 100),
      summary: sections[0]?.content?.slice(0, 200) || "",
      sections,
      sources: ctx.sources,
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
