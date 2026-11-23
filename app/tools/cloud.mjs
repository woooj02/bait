// Checks the cloud half against the real Firebase project: drill builder (ONLY_IN_CLOUD), then plays the new drill
// with the scripted partner, then the debrief in another language (PREFER_IN_CLOUD) and the ledger.
// Usage: node tools/cloud.mjs [shots-dir]   (needs app/.env.local and the dev server on :5173)
import fs from "node:fs";
import puppeteer from "puppeteer-core";
const out = process.argv[2] || "shots/cloud"; fs.mkdirSync(out, { recursive: true });
const b = await puppeteer.launch({ executablePath: "/opt/google/chrome/chrome", headless: "new", args: ["--no-first-run", "--window-size=1440,1000"], defaultViewport: { width: 1440, height: 1000 } });
const p = await b.newPage();
const errors = [], cloud = [];
p.on("pageerror", (e) => errors.push(String(e)));
p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
p.on("response", (r) => {
  if (/googleapis\.com/.test(r.url())) cloud.push(`${r.status()} ${r.url().replace(/\?.*$/, "").replace(/projects\/[^/]+/, "projects/…")}`);
  else if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`);
});
const BASE = process.env.BASE || "http://localhost:5173";
await p.goto(BASE + "/", { waitUntil: "networkidle0" });
await p.evaluate(() => { localStorage.clear(); localStorage.setItem("bait.settings.v1", JSON.stringify({ coach: true, partner: "scripted", language: "Spanish" })); });
await p.goto(BASE + "/#/new", { waitUntil: "networkidle0" });
await p.waitForSelector("textarea.alert-text");
// Use the bundled public FBI alert (the "Or start from a real FBI alert" button).
await p.$$eval("button.btn.small", (bs) => bs[0].click());
const t0 = Date.now();
let result = "";
for (let attempt = 1; attempt <= Number(process.env.TRIES || 3); attempt++) {
  await p.$$eval("button.btn.primary", (bs) => bs.find((x) => x.textContent.includes("Build"))?.click());
  await p.waitForSelector('a[href^="#/play/"], .error', { timeout: 600000 });
  result = await p.$eval("main, #app", (e) => e.innerText);
  console.log(`drill attempt ${attempt}: ${Math.round((Date.now() - t0) / 1000)} s · ${result.split("\n").filter((l) => /couldn|continues|steps ·/i.test(l)).join(" | ")}`);
  if (await p.$('a[href^="#/play/"]')) break;
}
await p.screenshot({ path: `${out}/1-drill.png`, fullPage: true });
const link = await p.$('a[href^="#/play/"]');
if (!link) { console.log("DRILL FAILED:", result.split("\n").filter((l) => /couldn|error|fail/i.test(l)).join(" | ")); }
else {
  const id = await link.evaluate((a) => a.getAttribute("href"));
  console.log("drill built:", id, "|", result.split("\n").filter((l) => /steps ·/.test(l)).join(""));
  await link.click();
  await p.waitForSelector(".bubble.scammer", { timeout: 10000 });
  for (const r of ["Who is this?", "Okay, what do I need to do?", "Okay, I'll do it now."]) {
    if (await p.$(".system")) break;
    await p.waitForFunction(() => !document.querySelector("textarea").disabled || document.querySelector(".system"), { timeout: 30000 });
    if (await p.$(".system")) break;
    await p.type("textarea", r); await p.keyboard.press("Enter");
    await new Promise((res) => setTimeout(res, 400));
    await p.waitForFunction(() => document.querySelector(".typing").hidden, { timeout: 30000 });
  }
  await p.screenshot({ path: `${out}/2-drill-play.png` });
  await p.click(".btn.danger").catch(() => {});
  await p.waitForSelector('a[href="#/debrief"]:not([hidden])', { timeout: 10000 });
  await p.click('a[href="#/debrief"]');
  await p.waitForSelector(".verdict");
}
if (!link) { await p.goto(BASE + "/#/play/wrong-number"); await p.waitForSelector(".bubble.scammer"); await p.click(".btn.danger"); await p.click('a[href="#/debrief"]'); await p.waitForSelector(".verdict"); }
await p.select("select", "Spanish");
await p.$$eval("button", (bs) => bs.find((x) => x.textContent.includes("Explain"))?.click());
await p.waitForSelector(".explain, .explain-out .error", { timeout: 120000 });
console.log("debrief:", (await p.$eval(".explain-out", (e) => e.innerText)).slice(0, 400).replace(/\n+/g, " / "));
await p.screenshot({ path: `${out}/3-debrief.png`, fullPage: true });
await p.evaluate(() => { location.hash = "#/ledger"; });
await new Promise((r) => setTimeout(r, 800));
console.log("ledger:", (await p.$eval("main, #app", (e) => e.innerText)).slice(0, 300).replace(/\n+/g, " / "));
await p.screenshot({ path: `${out}/4-ledger.png`, fullPage: true });
console.log("cloud requests:", cloud.length ? "\n  " + cloud.join("\n  ") : "none");
console.log("errors:", errors.length ? errors : "none");
await b.close();
