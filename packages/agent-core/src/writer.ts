import { getApiKey, getBaseUrl, getModel } from "./config.js";
import type { ReportSection, Source } from "./types.js";

const WRITER_SYSTEM_PROMPT = `You are a research report writer. Based on collected information, generate a structured analysis report.

Report structure:
1. # Summary (2-3 sentences overview)
2. # Analysis (one section per sub-question, using ## headings)
3. # Conclusion & Recommendations
4. # Sources

Requirements:
- Each claim must be supported by collected information
- Use Markdown format
- Language: concise and professional
- Mark uncertain findings with [信息不足]
- Do not fabricate information not found in the sources`;

const ANALYZE_PROMPT = `You are analyzing collected research data. For each sub-question, write a concise analysis paragraph based on the available information. Only use information present in the provided data. If information is insufficient, state that clearly.

Output format (JSON):
{
  "sections": [
    { "heading": "Section Title", "content": "Analysis paragraph in Markdown" }
  ]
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

export async function analyze(
  goal: string,
  subQuestions: { question: string; searchQueries: string[] }[],
  collectedContent: string[],
): Promise<ReportSection[]> {
  const content = collectedContent.join("\n\n---\n\n");
  const truncated = content.slice(0, 20000);

  const text = await chatCompletion(
    [
      { role: "system", content: ANALYZE_PROMPT },
      {
        role: "user",
        content: `Research goal: ${goal}\n\nSub-questions:\n${subQuestions
          .map((q) => `- ${q.question}`)
          .join("\n")}\n\nCollected data:\n${truncated}\n\nGenerate analysis sections. Output JSON only.`,
      },
    ],
    { response_format: { type: "json_object" }, max_tokens: 4000 },
  );

  try {
    const result = JSON.parse(text || "{}");
    return result.sections || [];
  } catch {
    return [
      { heading: "Analysis", content: text },
    ];
  }
}

export async function writeReport(
  goal: string,
  sections: ReportSection[],
  sources: Source[],
): Promise<string> {
  const sectionsText = sections
    .map((s) => `## ${s.heading}\n${s.content}`)
    .join("\n\n");

  const sourcesText = sources
    .map((s, i) => `${i + 1}. [${s.title}](${s.url})`)
    .join("\n");

  const report = await chatCompletion(
    [
      { role: "system", content: WRITER_SYSTEM_PROMPT },
      {
        role: "user",
        content: `Research goal: ${goal}\n\nAnalyzed content:\n${sectionsText}\n\nPlease compile this into a complete research report with proper structure. Include the sources section.\n\nSources:\n${sourcesText}`,
      },
    ],
    { max_tokens: 6000 },
  );

  return report || "# Report\n\nFailed to generate report.";
}

export async function writeFollowUpAnswer(input: {
  question: string;
  report: string;
  retrievedContext: Array<{ title: string; url: string; content: string; sourceType: "web" | "file"; score: number }>;
  recentMessages: Array<{ role: string; content: string }>;
}): Promise<string> {
  const retrievedText = input.retrievedContext
    .map((chunk, index) => [
      `[Retrieved Source ${index + 1}]`,
      `Type: ${chunk.sourceType}`,
      `Title: ${chunk.title}`,
      `URL: ${chunk.url}`,
      `Score: ${chunk.score.toFixed(2)}`,
      `Content:`,
      chunk.content,
    ].join("\n"))
    .join("\n\n");

  const recentMessagesText = input.recentMessages
    .map((message) => `${message.role}: ${message.content}`)
    .join("\n");

  const response = await chatCompletion([
    {
      role: "system",
      content: "You answer follow-up questions using only the task report, retrieved context, and recent conversation. Keep the answer concise, cite source titles inline when possible, and clearly say when the context is insufficient.",
    },
    {
      role: "user",
      content: `Task report:\n${input.report}\n\nRecent conversation:\n${recentMessagesText}\n\nRetrieved context:\n${retrievedText}\n\nFollow-up question: ${input.question}`,
    },
  ], { max_tokens: 1200 });

  return response || "[信息不足] 当前检索到的上下文不足以回答这个追问。";
}
