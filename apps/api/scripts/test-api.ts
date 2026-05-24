import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Read .env manually
const envPath = resolve(import.meta.dirname || ".", "..", ".env");
let API_KEY = "";
let BASE_URL = "https://api.openai.com/v1";

try {
  const env = readFileSync(envPath, "utf-8");
  for (const line of env.split("\n")) {
    const [k, ...v] = line.split("=");
    if (k === "OPENAI_API_KEY") API_KEY = v.join("=").trim();
    if (k === "LLM_BASE_URL") BASE_URL = v.join("=").trim();
  }
} catch {
  API_KEY = process.env.OPENAI_API_KEY || "";
  BASE_URL = process.env.LLM_BASE_URL || "";
}

console.log(`Base URL: ${BASE_URL}`);
console.log(`Key: ${API_KEY.slice(0, 12)}...`);

// Test LLM
try {
  const r = await fetch(`${BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${API_KEY}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: "say hi" }],
      max_tokens: 5,
    }),
  });
  console.log(`LLM status: ${r.status}`);
  const text = await r.text();
  console.log(`Response: ${text.slice(0, 300)}`);
} catch (e) {
  console.error("LLM FAIL:", e instanceof Error ? e.cause || e.message : String(e));
}

// Test Bing
console.log("\n--- Bing ---");
try {
  const r2 = await fetch("https://www.bing.com/search?q=test", {
    headers: { "User-Agent": "Mozilla/5.0", "Accept-Language": "zh-CN,zh;q=0.9" },
  });
  console.log(`Bing status: ${r2.status}`);
} catch (e) {
  console.error("Bing FAIL:", e instanceof Error ? e.cause || e.message : String(e));
}
