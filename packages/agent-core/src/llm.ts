import { getApiKey, getBaseUrl, getModel } from "./config.js";

export interface ChatCompletionOptions {
  max_tokens?: number;
  response_format?: { type: string };
  temperature?: number;
}

export async function chatCompletion(
  messages: { role: string; content: string }[],
  opts?: ChatCompletionOptions,
): Promise<string> {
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
      temperature: opts?.temperature ?? 0.3,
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
