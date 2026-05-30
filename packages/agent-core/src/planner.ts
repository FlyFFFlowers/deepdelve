import { getApiKey, getBaseUrl, getModel } from "./config.js";
import { getLanguageInstruction } from "./language.js";
import type { PlanOutput, UploadedFile } from "./types.js";

const PLANNER_SYSTEM_PROMPT = `You are a research task planner. Your job is to:
1. Understand the user's research question
2. Break it down into 3-5 sub-questions
3. Generate 1-2 search queries for each sub-question
4. Keep the output language aligned with the user's question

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
          content: `Research question: ${goal}${fileContext}\n\n${getLanguageInstruction(goal)}\n\nBreak this question down and plan the research. Output JSON only.`,
        },
      ],
    { response_format: { type: "json_object" }, max_tokens: 2000 },
  );

  const result = JSON.parse(content || "{}") as PlanOutput;
  const normalizedSubQuestions = Array.isArray(result.subQuestions)
    ? result.subQuestions
        .map((subQuestion) => normalizeSubQuestion(subQuestion, goal))
        .filter((subQuestion): subQuestion is PlanOutput["subQuestions"][number] => subQuestion !== null)
    : [];

  return {
    subQuestions: normalizedSubQuestions.length > 0 ? normalizedSubQuestions : [
      { question: goal, searchQueries: [goal] },
    ],
    overallApproach: result.overallApproach || "Analyze available information",
  };
}

function normalizeSubQuestion(
  subQuestion: unknown,
  goal: string,
): PlanOutput["subQuestions"][number] | null {
  if (!subQuestion || typeof subQuestion !== "object") {
    return null;
  }

  const candidate = subQuestion as {
    question?: unknown;
    searchQueries?: unknown;
  };

  const question = typeof candidate.question === "string" && candidate.question.trim().length > 0
    ? candidate.question.trim()
    : goal;

  const searchQueries = Array.isArray(candidate.searchQueries)
    ? candidate.searchQueries.filter(
        (query): query is string => typeof query === "string" && query.trim().length > 0,
      )
    : [];

  const expandedQueries = expandSearchQueries([question, ...searchQueries], goal);

  return {
    question,
    searchQueries: expandedQueries.length > 0 ? expandedQueries : [question],
  };
}

function expandSearchQueries(queries: string[], goal: string): string[] {
  const variants = new Set<string>();
  const seedText = [goal, ...queries].join(" ");
  const isChinese = containsChinese(seedText);
  const topic = extractCoreTopic(seedText, isChinese);
  const angles = detectResearchAngles(seedText, isChinese);

  for (const query of queries.length > 0 ? queries : [goal]) {
    addVariant(variants, simplifyQuery(query));
  }

  addVariant(variants, topic);

  for (const angle of angles) {
    addVariant(variants, `${topic} ${angle}`);
    addVariant(variants, `${topic} ${angle} ${buildGenericHint(angle, isChinese)}`);
  }

  for (const variant of buildGenericVariants(topic, isChinese, angles)) {
    addVariant(variants, variant);
  }

  if (variants.size === 0) {
    for (const query of queries.length > 0 ? queries : [goal]) {
      addVariant(variants, query);
    }
  }

  return Array.from(variants).filter((query) => query.length > 0).slice(0, 6);
}

function addVariant(target: Set<string>, value: string): void {
  const normalized = value.trim().replace(/\s+/g, " ");
  if (normalized) {
    target.add(normalized);
  }
}

function simplifyQuery(query: string): string {
  const chineseTerms = query.match(/[\u4e00-\u9fff]{2,}/g) || [];
  if (chineseTerms.length === 0) {
    return query;
  }

  const fragments = new Set<string>();
  for (const term of chineseTerms) {
    fragments.add(term);
    if (term.length > 4) {
      for (let i = 0; i < term.length - 1; i += 2) {
        const chunk = term.slice(i, i + 2);
        if (chunk.length === 2) {
          fragments.add(chunk);
        }
      }
    }
  }

  return Array.from(fragments).slice(0, 4).join(" ");
}

function buildGenericVariants(topic: string, isChinese: boolean, angles: string[]): string[] {
  const variants = new Set<string>();
  const prefix = isChinese ? topic : topic.toLowerCase();
  const extraTerms = isChinese
    ? ["背景", "定义", "原理", "机制", "原因", "影响", "比较", "趋势", "案例", "方法"]
    : ["background", "definition", "principles", "mechanism", "causes", "impact", "comparison", "trend", "examples", "methods"];

  for (const term of extraTerms) {
    addVariant(variants, `${prefix} ${term}`);
  }

  for (const angle of angles) {
    addVariant(variants, `${prefix} ${angle}`);
  }

  return Array.from(variants);
}

function buildGenericHint(angle: string, isChinese: boolean): string {
  if (isChinese) {
    switch (angle) {
      case "定义":
      case "概念":
        return "基本定义";
      case "原理":
      case "机制":
        return "核心机制";
      case "原因":
        return "主要原因";
      case "影响":
        return "实际影响";
      case "比较":
        return "差异比较";
      case "趋势":
        return "发展趋势";
      case "案例":
      case "实例":
        return "典型案例";
      case "方法":
      case "过程":
        return "研究方法";
      default:
        return "相关研究";
    }
  }

  switch (angle) {
    case "definition":
    case "concept":
      return "basic definition";
    case "principles":
    case "mechanism":
      return "core mechanism";
    case "causes":
      return "main causes";
    case "impact":
      return "practical impact";
    case "comparison":
      return "key differences";
    case "trend":
      return "development trend";
    case "examples":
      return "typical examples";
    case "methods":
      return "research methods";
    default:
      return "related research";
  }
}

function detectResearchAngles(text: string, isChinese: boolean): string[] {
  const normalized = text.toLowerCase();

  if (isChinese) {
    if (/为什么|为何|原因/.test(text)) return ["原因", "机制", "影响"];
    if (/如何|怎么|怎样|过程|方法/.test(text)) return ["方法", "过程", "步骤"];
    if (/是什么|什么是|定义|概念/.test(text)) return ["定义", "概念", "背景"];
    if (/区别|差异|比较|对比/.test(text)) return ["比较", "差异", "案例"];
    if (/影响|作用|意义|结果|后果/.test(text)) return ["影响", "作用", "结果"];
    if (/趋势|发展|变化|演变/.test(text)) return ["趋势", "发展", "变化"];
    if (/例子|案例|实例|应用/.test(text)) return ["案例", "实例", "应用"];
    return ["定义", "原理", "影响"];
  }

  if (/why|cause|reason/i.test(normalized)) return ["causes", "mechanism", "impact"];
  if (/how|process|method|steps/i.test(normalized)) return ["methods", "process", "steps"];
  if (/what|define|definition|concept/i.test(normalized)) return ["definition", "concept", "background"];
  if (/compare|difference|versus|contrast/i.test(normalized)) return ["comparison", "differences", "cases"];
  if (/impact|effect|consequence|influence/i.test(normalized)) return ["impact", "effects", "consequences"];
  if (/trend|development|evolution|change/i.test(normalized)) return ["trend", "development", "change"];
  if (/example|case|instance|application/i.test(normalized)) return ["examples", "cases", "applications"];
  return ["definition", "mechanism", "impact"];
}

function extractCoreTopic(text: string, isChinese: boolean): string {
  if (isChinese) {
    const cleaned = text
      .replace(/[？?！!。.,，、:：;；"'“”‘’()[\]{}]/g, " ")
      .replace(/\b(why|how|what|which|when|where|who)\b/gi, " ")
      .replace(/为什么|为何|怎么|怎样|如何|什么是|是什么|哪些|哪种|多少|是否|有何|请问|研究|分析|解释|探讨|讨论/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    const fragments = cleaned.match(/[\u4e00-\u9fff]{2,}/g) || [];
    if (fragments.length > 0) {
      return fragments.slice(0, 4).join(" ");
    }

    return cleaned || text.trim();
  }

  const cleaned = text
    .toLowerCase()
    .replace(/[?!.:,;"'()\[\]{}]/g, " ")
    .replace(/\b(why|how|what|which|when|where|who|please|research|analysis|explain|discuss)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const fragments = cleaned.split(/\s+/).filter((term) => term.length >= 3);
  if (fragments.length > 0) {
    return fragments.slice(0, 5).join(" ");
  }

  return cleaned || text.trim();
}

function containsChinese(text: string): boolean {
  return /[\u4e00-\u9fff]/.test(text);
}
