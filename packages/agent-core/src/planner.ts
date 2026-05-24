import { getApiKey, getBaseUrl, getModel } from "./config.js";
import type { PlanOutput, UploadedFile } from "./types.js";

const PLANNER_SYSTEM_PROMPT = `You are a research task planner. Your job is to:
1. Understand the user's research question
2. Break it down into 3-5 sub-questions
3. Generate 1-2 search queries for each sub-question

Output strictly as JSON:
{
  "subQuestions": [
    { "question": "sub question text", "searchQueries": ["query1", "query2"] }
  ],
  "overallApproach": "one sentence describing the analysis approach"
}`;

async function chatCompletion(messages: { role: string; content: string }[], opts?: { max_tokens?: number; response_format?: { type: string } }): Promise<string> {
  const url = `${getBaseUrl()}/chat/completions`;
  const r = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${getApiKey()}`,
    },
    body: JSON.stringify({
      model: getModel(),
      messages,
      temperature: 0.3,
      max_tokens: opts?.max_tokens || 2000,
      response_format: opts?.response_format,
    }),
  });

  if (!r.ok) {
    const text = await r.text();
    throw new Error(`LLM API error ${r.status}: ${text.slice(0, 200)}`);
  }

  const data = (await r.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  return data.choices?.[0]?.message?.content || "";
}

export async function plan(
  goal: string,
  files?: UploadedFile[],
): Promise<PlanOutput> {
  let fileContext = "";
  if (files && files.length > 0) {
    fileContext = `\n\nReference files uploaded by the user:\n${files
      .map((f) => `--- ${f.name} ---\n${f.content.slice(0, 2000)}`)
      .join("\n")}`;
  }

  const content = await chatCompletion(
    [
      { role: "system", content: PLANNER_SYSTEM_PROMPT },
      {
        role: "user",
        content: `Research question: ${goal}${fileContext}\n\nBreak this question down and plan the research. Output JSON only.`,
      },
    ],
    { response_format: { type: "json_object" }, max_tokens: 2000 },
  );

  const result = JSON.parse(content || "{}") as PlanOutput;

  return {
    subQuestions: result.subQuestions || [
      { question: goal, searchQueries: [goal] },
    ],
    overallApproach: result.overallApproach || "Analyze available information",
  };
}