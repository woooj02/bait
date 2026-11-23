// Runs the on-device evaluation page in the Nano test profile and saves the results.
// Usage: node tools/eval.mjs observer dev|test  |  node tools/eval.mjs scammer [perStage]
import fs from "node:fs";
import puppeteer from "puppeteer-core";
const profile = process.env.NANO_PROFILE || `${process.env.HOME}/.cache/bait-nano-live`;
const [kind = "observer", arg = "test"] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: "/opt/google/chrome/chrome", headless: false, defaultViewport: null, ignoreDefaultArgs: true,
  args: [`--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--window-size=900,900"], protocolTimeout: 1_800_000 });
const [p] = await b.pages();
p.on("console", (m) => { if (m.type() === "error") console.error("console:", m.text()); });
await p.goto("http://localhost:5173/eval.html", { waitUntil: "networkidle0" });
console.log("device:", await p.evaluate(() => window.__eval.deviceStatus()));
const t0 = Date.now();
const r = kind === "scammer"
  ? await p.evaluate((n) => window.__eval.scammer(n), Number(arg) || 3)
  : kind === "checker"
    ? await p.evaluate((w, n, only) => window.__eval.checker(w, n, only), arg, Number(process.argv[4] ?? 0), process.argv[5] === "shots-only")
    : await p.evaluate((w) => window.__eval.observer(w), arg);
r.ranAt = new Date().toISOString(); r.wallSeconds = Math.round((Date.now() - t0) / 1000);
r.chrome = await b.version();
fs.mkdirSync("eval", { recursive: true });
const file = `eval/${kind}-${kind === "scammer" ? "all" : arg}${process.argv[5] === "shots-only" ? "-shots" : ""}.json`; // checker: node tools/eval.mjs checker dev|test [screenshots]
fs.writeFileSync(file, JSON.stringify(r, null, 1));
const brief = JSON.parse(JSON.stringify(r, (k, v) => (["items", "rows"].includes(k) ? undefined : v)));
console.log(JSON.stringify(brief, null, 1));
console.log("saved", file);
await b.close();
