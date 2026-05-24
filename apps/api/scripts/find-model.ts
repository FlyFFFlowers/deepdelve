const API_KEY = "sk-2dbaad5bef40f9fe3219f5eeb98900a202256902184ddedb";
const BASE = "https://bate.beeapi.ai/v1";

async function test(model: string) {
  try {
    const r = await fetch(`${BASE}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${API_KEY}` },
      body: JSON.stringify({ model, messages: [{ role: "user", content: "say hi" }], max_tokens: 10 }),
    });
    const t = await r.text();
    console.log(`${model}: ${r.status} ${t.slice(0, 200)}`);
  } catch (e) {
    console.log(`${model}: ERROR - ${e instanceof Error ? e.message : String(e)}`);
  }
}

await test("mimo-v2.5-pro");
await test("mimo-v2.5");
