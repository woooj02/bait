// Accessibility audit: runs axe-core (WCAG 2.0/2.1 A and AA, plus best practices) on every screen of the demo path.
// Usage: node tools/a11y.mjs   (needs the dev server on :5173). Automated checks find only some problems.
import fs from "node:fs";
import puppeteer from "puppeteer-core";
const AXE = fs.readFileSync(new URL("../node_modules/axe-core/axe.min.js", import.meta.url), "utf8");
const BASE = process.env.BASE || "http://localhost:5173";
const b = await puppeteer.launch({ executablePath: "/opt/google/chrome/chrome", headless: "new", defaultViewport: { width: 1536, height: 864 } });
const p = await b.newPage();
// A11Y_PHONE=1 audits the phone layout (bottom tab bar, single column).
if (process.env.A11Y_PHONE) await p.setViewport({ width: 412, height: 915, deviceScaleFactor: 2.6, isMobile: true, hasTouch: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let total = 0;
async function audit(name) {
  // Let entrance animations finish: a chip caught mid-fade fails contrast, but nobody reads it at that moment.
  await p.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Infinity), { timeout: 8000 }).catch(() => {});
  await p.addScriptTag({ content: AXE });
  const v = await p.evaluate(async () => (await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "best-practice"] })).violations
    .map((x) => `[${x.impact}] ${x.id} ×${x.nodes.length}: ${x.help} (${x.nodes[0].target.join(" ")})`));
  total += v.length;
  console.log(`${name}: ${v.length} violation${v.length === 1 ? "" : "s"}${v.length ? "\n  " + v.join("\n  ") : ""}`);
}
await p.goto(BASE + "/");
await p.evaluate(() => localStorage.setItem("bait.settings.v1", JSON.stringify({ coach: true, partner: "scripted", language: "Spanish", textSize: "normal" })));
await p.reload(); await p.waitForSelector(".scenario"); await wait(5000); await audit("home");
await p.goto(BASE + "/#/play/wrong-number"); await p.waitForSelector(".bubble.scammer"); await wait(1500);
await p.type('textarea[aria-label="Your reply"]', "I'm Ruth from Lakewood"); await p.keyboard.press("Enter"); await wait(3000); await audit("play");
await p.click(".btn.danger"); await p.click('a[href="#/debrief"]'); await p.waitForSelector(".verdict"); await audit("debrief");
await p.evaluate(() => { location.hash = "#/ledger"; }); await wait(600); await audit("receipt");
await p.evaluate(() => { location.hash = "#/new"; }); await wait(600); await audit("drill builder");
await p.evaluate(() => { location.hash = "#/check"; }); await wait(600);
await p.$$eval("button", (bs) => bs.find((x) => x.textContent === "A toll text").click());
await p.$$eval("main button.btn.primary", (bs) => bs[0].click()); await p.waitForSelector(".result"); await audit("check a message");
await p.click(".q-buttons .btn:nth-child(2)"); await p.waitForSelector(".answered"); await audit("check: a follow-up question answered");
await p.evaluate(() => localStorage.clear()); await p.goto(BASE + "/"); await p.waitForSelector(".scenario");
await p.$$eval("a", (as) => as.find((x) => x.textContent.startsWith("Start your first practice")).click()); await p.waitForSelector("dialog[open]"); await audit("partner chooser");
console.log(total ? `${total} violations` : "0 violations on all 8 screens");
await b.close();
process.exit(total ? 1 : 0);
