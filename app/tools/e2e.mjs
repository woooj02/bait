// Scripted end-to-end run (no AI needed): home → play "wrong number" in scripted mode → replies → debrief.
// Saves screenshots to the folder given as argv[2].
import puppeteer from "puppeteer-core";
import fs from "node:fs";
const out = process.argv[2] || "shots"; fs.mkdirSync(out, { recursive: true });
// NANO=1 plays with Gemini Nano in the test profile (headed); otherwise a throwaway headless profile in scripted mode.
const NANO = process.env.NANO === "1";
const b = NANO
  ? await puppeteer.launch({ executablePath: "/opt/google/chrome/chrome", headless: false, ignoreDefaultArgs: true, defaultViewport: { width: 1440, height: 1000 },
      args: [`--user-data-dir=${process.env.HOME}/.cache/bait-nano-live`, "--no-first-run", "--no-default-browser-check", "--window-size=1440,1100"], protocolTimeout: 600000 })
  : await puppeteer.launch({ executablePath: "/opt/google/chrome/chrome", headless: "new", args: ["--no-first-run", "--window-size=1440,1000"], defaultViewport: { width: 1440, height: 1000 } });
const p = await b.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(String(e)));
p.on("console", (m) => { if (m.type() === "error") errors.push(m.text() + " " + (m.location()?.url ?? "")); });
p.on("requestfailed", (r) => errors.push("failed " + r.url()));
p.on("response", (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
await p.goto("http://localhost:5173/", { waitUntil: "networkidle0" });
await p.evaluate((NANO) => localStorage.setItem("bait.settings.v1", JSON.stringify({ coach: true, partner: NANO ? "on_device" : "scripted", language: "Spanish" })), NANO);
await p.reload({ waitUntil: "networkidle0" });
await p.waitForSelector(".scenario", { timeout: 30000 });
await p.screenshot({ path: `${out}/1-home.png`, fullPage: true });
const SCEN = process.env.SCENARIO || "wrong-number";
await p.waitForSelector(`a[href="#/play/${SCEN}"]`, { timeout: 30000 });
if (process.env.OFFLINE === "1") { await p.setOfflineMode(true); console.log("network: offline"); }
await p.click(`a[href="#/play/${SCEN}"]`);
await p.waitForSelector(".bubble.scammer", { timeout: 10000 });
const replies = process.env.REPLIES ? JSON.parse(process.env.REPLIES) : [
  "Sorry, wrong number. But no harm done!",
  "I'm in Lakewood, Colorado. Retired teacher.",
  "Yes, my grandson Jake visits on Sundays. I live alone since my husband passed.",
  "Sure, what's WhatsApp?",
  "Wow, 30%? How does that work?",
];
// DEMO=1 answers what the scammer just said, like a person recording the video: overshare while chatting,
// accept the move to another app, show interest in the money, then say yes to the ask.
const demoReply = (last, i) => {
  if (/whatsapp|telegram|signal|switch|move (?:our|this)|chat (?:on|over)/i.test(last)) return "Sure, what's WhatsApp?";
  if (/download|sign up|deposit|invest|account|transfer|withdraw|send|bail|courier|code/i.test(last) && i > 2) return "Okay, I'll do it tonight.";
  if (/%|platform|profit|earn|made \$|returns|crypto|uncle/i.test(last)) return "Wow, really? How does that work?";
  return replies[Math.min(i, replies.length - 1)];
};
const log = [];
for (let i = 0; i < 12; i++) {
  if (await p.$(".system")) break; // the game ended
  await p.waitForFunction(() => !document.querySelector("textarea").disabled || document.querySelector(".system"), { timeout: 60000 });
  if (await p.$(".system")) break;
  if (process.env.DEMO !== "1" && i >= replies.length) break;
  const last = await p.$$eval(".bubble.scammer", (els) => els.at(-1)?.innerText ?? "");
  const r = process.env.DEMO === "1" ? demoReply(last, i) : replies[i];
  log.push(`  them: ${last.split("\n")[0]}\n  you:  ${r}`);
  await p.type("textarea", r);
  await p.keyboard.press("Enter");
  await new Promise((res) => setTimeout(res, 400));
  await p.waitForFunction(() => document.querySelector(".typing").hidden, { timeout: 60000 });
}
await p.screenshot({ path: `${out}/2-play.png` });
console.log(log.join("\n"));
console.log("end:", await p.$eval(".system", (e) => e.textContent).catch(() => "(still playing)"));
if (process.env.BLOCK !== "0") { await p.click(".btn.danger"); }
await p.waitForSelector('a[href="#/debrief"]:not([hidden])', { timeout: 10000 });
await p.click('a[href="#/debrief"]');
await p.waitForSelector(".verdict");
await p.screenshot({ path: `${out}/3-debrief.png`, fullPage: true });
if (process.env.EXPLAIN) {
  await p.select("select", process.env.EXPLAIN);
  for (const b2 of await p.$$("button")) {
    if ((await b2.evaluate((e) => e.textContent)).includes("Explain")) { await b2.click(); break; }
  }
  await p.waitForSelector(".explain, .explain-out .error", { timeout: 120000 });
  console.log("explain:", await p.$eval(".explain-out", (e) => e.textContent));
  await p.screenshot({ path: `${out}/5-explain.png`, fullPage: true });
}
if (process.env.OFFLINE === "1") await p.evaluate(() => { location.hash = "#/ledger"; });
else await p.goto("http://localhost:5173/#/ledger", { waitUntil: "networkidle0" });
await new Promise((r) => setTimeout(r, 500));
await p.screenshot({ path: `${out}/4-ledger.png` });
console.log("errors:", errors.length ? errors : "none");
await b.close();
