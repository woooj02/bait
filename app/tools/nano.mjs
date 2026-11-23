// Dev harness: a separate Chrome profile for testing Gemini Nano without touching your own browser.
//   node tools/nano.mjs status     prints LanguageModel availability
//   node tools/nano.mjs download   opens Bait and clicks its download button (Firebase AI Logic initializeDeviceModel)
// Needs the dev server on :5173. Env: NANO_PROFILE (default ~/.cache/bait-nano-live).
// All inference goes through Firebase AI Logic in the app itself (see eval.html / tools/eval.mjs).
import fs from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer-core";

const profile = process.env.NANO_PROFILE || path.join(process.env.HOME, ".cache", "bait-nano-live");
fs.mkdirSync(profile, { recursive: true });
const localState = path.join(profile, "Local State");
if (!fs.existsSync(localState)) {
  fs.writeFileSync(localState, JSON.stringify({ browser: { enabled_labs_experiments: ["gemma4-for-built-in-ai@1"] } }));
}
// Puppeteer's default flags disable component updates (which is how Chrome downloads the model), so they are
// switched off; that also drops Puppeteer's userDataDir handling, so the profile is passed as a flag.
const browser = await puppeteer.launch({
  executablePath: "/opt/google/chrome/chrome", headless: false, defaultViewport: null, ignoreDefaultArgs: true,
  args: [`--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--window-size=1200,900"],
});
const [page] = await browser.pages();
await page.goto("http://localhost:5173/", { waitUntil: "networkidle0" });
const EN = { expectedInputs: [{ type: "text", languages: ["en"] }], expectedOutputs: [{ type: "text", languages: ["en"] }] };
const avail = () => page.evaluate((o) => ("LanguageModel" in self ? LanguageModel.availability(o) : "missing"), EN);
try {
  console.log("availability:", await avail());
  if (process.argv[2] === "download") {
    const btn = await page.waitForSelector(".partner .btn", { timeout: 15000 }).catch(() => null);
    if (btn) await btn.click(); // a real click, so Chrome sees user activation
    for (let i = 0; i < 540 && (await avail()) !== "available"; i++) {
      await new Promise((r) => setTimeout(r, 10000));
      console.log(new Date().toISOString(), await avail(), await page.$eval(".partner", (e) => e.textContent?.slice(0, 80)).catch(() => ""));
    }
    console.log("availability:", await avail());
  }
} finally {
  await browser.close();
}
