const API_KEY = "sk-2dbaad5bef40f9fe3219f5eeb98900a202256902184ddedb";
const BASE = "https://bate.beeapi.ai/v1";
const MODEL = "mimo-v2.5-pro";

async function testJson() {
  // Test with response_format json_object
  const r = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${API_KEY}` },
    body: JSON.stringify({
      model: MODEL,
      messages: [{ role: "user", content: "Return JSON: {\"hello\": \"world\"}" }],
      response_format: { type: "json_object" },
      max_tokens: 50,
    }),
  });
  console.log("With json_object:", r.status);
  const t = await r.text();
  console.log(t.slice(0, 400));

  // Test WITHOUT response_format
  const r2 = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${API_KEY}` },
    body: JSON.stringify({
      model: MODEL,
      messages: [{ role: "user", content: "Return JSON: {\"hello\": \"world\"}" }],
      max_tokens: 50,
    }),
  });
  console.log("\nWithout json_object:", r2.status);
  const t2 = await r2.text();
  console.log(t2.slice(0, 400));
}

testJson();
