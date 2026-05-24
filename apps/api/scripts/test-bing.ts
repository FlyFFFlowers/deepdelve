import * as cheerio from "cheerio";
const { load } = cheerio;

// Fetch Bing results
const r = await fetch("https://www.bing.com/search?q=鸟为什么会飞", {
  headers: {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    "Accept-Language": "zh-CN,zh;q=0.9",
  },
});
console.log("Bing status:", r.status);

const html = await r.text();
const $ = load(html);

// Try multiple Bing selectors
let results = 0;
for (const sel of ["li.b_algo", ".b_algo", "ol#b_results > li", ".b_ans", "h2 a"]) {
  const count = $(sel).length;
  if (count > 0) console.log(`Selector "${sel}": ${count} found`);
  $(sel).each((i, el) => {
    if (results >= 5) return;
    const title = $(el).find("h2 a").text().trim() || $(el).text().trim().slice(0, 80);
    const url = $(el).find("h2 a").attr("href") || $(el).find("a").attr("href") || "";
    const snippet = $(el).find("p").first().text().trim() || $(el).find(".b_caption p").text().trim();
    if (title && url) {
      console.log(`  [${++results}] ${title.slice(0, 60)}`);
      console.log(`      ${url.slice(0, 100)}`);
    }
  });
}
console.log(`\nTotal results: ${results}`);
