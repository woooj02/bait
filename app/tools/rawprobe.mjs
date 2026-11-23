// Developer probe: send raw prompts through Firebase AI Logic (cloud) from the eval page. Usage: node tools/rawprobe.mjs '[["model","prompt"],...]'
import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({ executablePath: "/opt/google/chrome/chrome", headless: "new", args: ["--no-first-run"], protocolTimeout: 900000 });
const p = await b.newPage();
await p.goto("http://localhost:5173/eval.html", { waitUntil: "networkidle0" });
for (const [m, prompt] of JSON.parse(process.argv[2])) {
  const r = await p.evaluate((m, x) => window.__eval.rawProbe(m, x), m, prompt);
  console.log(m, "|", prompt.slice(0, 60), "|", JSON.stringify(r).slice(0, 200));
}
await b.close();
