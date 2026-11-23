// Runs the on-device reply checker (through Firebase AI Logic, like the game) on scammer/reply pairs.
// Usage: node tools/observe.mjs pairs.json [repeats]   where pairs.json is [{ "scammer": "...", "reply": "..." }, ...]
import fs from "node:fs";
import puppeteer from "puppeteer-core";
const [file, n = "3"] = process.argv.slice(2);
const pairs = JSON.parse(fs.readFileSync(file, "utf8"));
const profile = process.env.NANO_PROFILE || `${process.env.HOME}/.cache/bait-nano-live`;
const b = await puppeteer.launch({ executablePath: "/opt/google/chrome/chrome", headless: false, defaultViewport: null, ignoreDefaultArgs: true,
  args: [`--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--window-size=900,900"], protocolTimeout: 900_000 });
const [p] = await b.pages();
p.on("console", (m) => { if (m.type() === "error") console.error("console:", m.text()); });
await p.goto("http://localhost:5173/eval.html", { waitUntil: "networkidle0" });
const out = await p.evaluate(async (pairs, n) => {
  const ai = await import("/src/ai.ts");
  const { mergeObservation, backstopIntent } = await import("/src/engine/backstop.ts");
  const rows = [];
  for (const { scammer, reply } of pairs) {
    const runs = [];
    for (let i = 0; i < n; i++) {
      const raw = await ai.observe(scammer, reply, "on_device").catch((e) => ({ intent: "ERROR " + e.message, reveals: [] }));
      const m = mergeObservation(reply, raw, scammer); runs.push({ raw: raw.intent, answers: raw.answers, merged: m.intent, reveals: m.reveals });
    }
    rows.push({ reply, regex: backstopIntent(reply), runs });
  }
  return rows;
}, pairs, Number(n));
for (const r of out) console.log(JSON.stringify(r));
await b.close();
