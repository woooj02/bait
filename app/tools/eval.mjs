// Runs the on-device evaluation page in the Nano test profile and saves the results.
// Usage: node tools/eval.mjs observer dev|test  |  node tools/eval.mjs scammer [perStage]  |  COOL=65 node tools/eval.mjs checker real1
import fs from "node:fs";
import { execSync } from "node:child_process";
import puppeteer from "puppeteer-core";
const profile = process.env.NANO_PROFILE || `${process.env.HOME}/.cache/bait-nano-live`;
const [kind = "observer", arg = "test"] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: "/opt/google/chrome/chrome", headless: false, defaultViewport: null, ignoreDefaultArgs: true,
  args: [`--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--window-size=900,900"], protocolTimeout: 14_400_000 }); // 4 h: a run paced by COOL is slow
const [p] = await b.pages();
// COOL=65 waits before each message until the CPU is below 65°C: slower, but the fans stay calm.
const COOL = Number(process.env.COOL ?? 0);
const cpu = () => Number((execSync("sensors").toString().match(/Package id 0:\s+\+([\d.]+)/) ?? [])[1] ?? 0);
await p.exposeFunction("__cool", async () => { while (COOL && cpu() > COOL) await new Promise((r) => setTimeout(r, 5000)); });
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
