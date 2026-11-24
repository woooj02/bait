// End-to-end test of the Chrome extension with the real Gemini Nano, on a private X display (Xephyr :7):
// a made-up page with a scam text → select it with the mouse → a real right-click → "Check with Bait, on this
// computer" → the side panel checks it on this computer. Then it lists every non-extension URL the panel fetched
// (expected: none). Branded Chrome no longer takes --load-extension, so the build is loaded over a debugging pipe.
// Usage: npm run build:extension, then
//   DISPLAY=:7 node tools/extension-e2e.mjs [--explore] [--record out.mp4] [--shots dir] [--scale 1.5] [--menu-keys Up,Up,Return]
// --scale runs Chrome at that device scale (1.5: the side panel is readable in a 1080p video); --record starts after
// Chrome's startup bubbles are closed and writes <out>.marks.json with when each step happened.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import puppeteer from "puppeteer-core";

const arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null);
const profile = process.env.NANO_PROFILE || `${os.homedir()}/.cache/bait-nano-live`;
const ext = path.resolve("../dist-extension");
const shots = arg("--shots") ?? os.tmpdir();
const menuKeys = arg("--menu-keys")?.split(",") ?? null; // default: click the menu item with the pointer
const SCALE = Number(arg("--scale") ?? 1.5);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const x = (...a) => execFileSync("python3", ["tools/xinput.py", ...a.map(String)], { env: process.env });
const grab = (name) => execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "x11grab", "-video_size", "1920x1080", "-i", process.env.DISPLAY,
  "-frames:v", "1", path.join(shots, name)]);
async function glide(x0, y0, x1, y1, ms = 600, steps = 24) {
  for (let i = 1; i <= steps; i++) { x("move", Math.round(x0 + ((x1 - x0) * i) / steps), Math.round(y0 + ((y1 - y0) * i) / steps)); await wait(ms / steps); }
}

const MESSAGE = "SECURITY ALERT: A charge of $499.99 was attempted on your account. If this was NOT you, call our fraud team now at "
  + "1-888-555-0193. Do not log in to your account until you have spoken to an agent.";
const page = path.join(os.tmpdir(), "bait-demo-inbox.html");
fs.writeFileSync(page, `<!doctype html><meta charset="utf-8"><title>Inbox</title>
<body style="margin:0;font:18px/1.6 system-ui,sans-serif;background:#f3f4f6;color:#111">
<div style="background:#334155;color:#fff;padding:14px 28px;font-weight:600">Inbox <span style="opacity:.7;font-weight:400">· a made-up page for this demo</span></div>
<div style="max-width:860px;margin:36px auto;background:#fff;border-radius:12px;padding:28px 36px;box-shadow:0 1px 4px #0002">
<div style="color:#555;font-size:15px">From: Account Security &lt;alerts@secure-account-help.top&gt;</div>
<h2 style="margin:.3em 0 1em">Urgent: unusual charge on your account</h2>
<p id="msg" style="font-size:20px">${MESSAGE}</p></div></body>`);

execFileSync("xsetroot", ["-cursor_name", "left_ptr"], { env: process.env }); // an arrow, not X's default "X", over menus
let rec = null, t_rec = 0;
const marks = [];
const mark = (what) => { if (rec) marks.push({ t: +((Date.now() - t_rec) / 1000).toFixed(1), what }); };
const b = await puppeteer.launch({ executablePath: "/opt/google/chrome/chrome", headless: false, defaultViewport: null, ignoreDefaultArgs: true,
  protocolTimeout: 300_000, args: [`--user-data-dir=${profile}`, "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", "--no-first-run",
    "--no-default-browser-check", `--force-device-scale-factor=${SCALE}`, `--window-size=${Math.round(1920 / SCALE)},${Math.round(1080 / SCALE)}`, "--window-position=0,0", "--hide-crash-restore-bubble", "about:blank"] });
let id = null;
try {
  id = await b.installExtension(ext);
  console.log("extension loaded:", id);
  const [tab] = await b.pages();
  await tab.goto(`file://${page}`);
  await wait(4000);
  grab("ext-0-start.png");
  // This test Chrome shows "Can't update Chrome" at startup (no switch turns it off): close it with its x.
  x("move", Math.round(1920 - 35 * SCALE), Math.round(111 * SCALE)); x("click", 1); await wait(600);
  x("move", 960, 700); await wait(400);
  grab("ext-0-clean.png");
  if (arg("--record")) {
    rec = spawn("ffmpeg", ["-loglevel", "error", "-y", "-f", "x11grab", "-framerate", "30", "-video_size", "1920x1080", "-i", process.env.DISPLAY,
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", arg("--record")], { stdio: ["pipe", "inherit", "inherit"] });
    t_rec = Date.now(); await wait(1500);
  }
  // Screen position of the message's first and last characters (no window manager on Xephyr: the window sits at 0,0).
  const pos = await tab.evaluate(() => {
    const el = document.getElementById("msg"), r = document.createRange();
    r.selectNodeContents(el);
    const rects = [...r.getClientRects()], first = rects[0], last = rects[rects.length - 1];
    const top = window.screenY + (window.outerHeight - window.innerHeight), left = window.screenX, s = window.devicePixelRatio;
    const p = { x0: left + first.left + 1, y0: top + first.top + first.height / 2, x1: left + last.right - 1, y1: top + last.top + last.height / 2,
      cx: left + (first.left + last.right) / 2, cy: top + (first.top + last.bottom) / 2 };
    return Object.fromEntries(Object.entries(p).map(([k, v]) => [k, Math.round(v * s)]));
  });
  mark("pointer moves to the message"); await glide(960, 700, pos.x0, pos.y0, 800);
  x("move", pos.x0, pos.y0); await wait(200);
  execFileSync("python3", ["-c", `
import time
from Xlib import X, display
from Xlib.ext import xtest
d = display.Display()
xtest.fake_input(d, X.ButtonPress, 1); d.sync()
steps = 30
for i in range(1, steps + 1):
    xtest.fake_input(d, X.MotionNotify, x=round(${pos.x0} + (${pos.x1} - ${pos.x0}) * i / steps), y=round(${pos.y0} + (${pos.y1} - ${pos.y0}) * i / steps)); d.sync(); time.sleep(0.04)
xtest.fake_input(d, X.ButtonRelease, 1); d.sync()`], { env: process.env });
  const selected = await tab.evaluate(() => getSelection().toString());
  console.log("selected:", JSON.stringify(selected.slice(0, 80)), `(${selected.length} chars)`);
  await wait(700);
  x("move", Math.round(pos.cx), Math.round(pos.y0)); await wait(300);
  x("click", 3); mark("right-click: the menu"); await wait(1200);
  grab("ext-1-menu.png");
  if (process.argv.includes("--explore")) { x("key", "Escape"); console.log("menu screenshot:", path.join(shots, "ext-1-menu.png")); }
  else {
    // Chrome draws the menu at the pointer; our item is the 6th row (measured on the --explore screenshot).
    if (menuKeys) x("key", ...menuKeys);
    else { await glide(pos.cx, pos.y0, Math.round(pos.cx + 150 * SCALE), Math.round(pos.y0 + 196 * SCALE), 700, 20); await wait(400); x("click", 1); }
    mark("clicked Check with Bait");
    const t0 = Date.now();
    let panel = null;
    for (let i = 0; i < 40 && !panel; i++) {
      const t = b.targets().find((t) => t.url().startsWith(`chrome-extension://${id}/sidepanel.html`));
      if (t) panel = await t.asPage();
      else await wait(250);
    }
    if (!panel) throw new Error("the side panel didn't open");
    console.log(`side panel open after ${Date.now() - t0} ms`); mark("side panel open, Nano checking");
    await panel.waitForSelector(".card.result", { timeout: 120_000 }); mark("verdict shown");
    await wait(1500);
    grab("ext-2-panel.png");
    const r = await panel.evaluate(() => ({
      level: document.querySelector(".result-head h2")?.textContent,
      signs: [...document.querySelectorAll(".flaglist li strong")].map((e) => e.textContent),
      where: document.querySelector(".card.result .where")?.textContent,
      practise: document.querySelector(".practise-row a")?.textContent,
      report: !!document.querySelector(".card.report"),
      offDevice: performance.getEntriesByType("resource").map((e) => e.name).filter((u) => !u.startsWith("chrome-extension://")),
    }));
    console.log(JSON.stringify({ ...r, totalSeconds: (Date.now() - t0) / 1000 }, null, 1));
    await wait(2500);
    await panel.evaluate(() => document.querySelector(".card.report")?.scrollIntoView({ behavior: "smooth" })); mark("scroll to Report it");
    await wait(4000);
    grab("ext-3-report.png");
  }
} finally {
  if (id) await b.uninstallExtension(id).catch(() => {});
  await b.close();
  if (rec) {
    rec.stdin.write("q"); await new Promise((r) => rec.on("close", r));
    fs.writeFileSync(arg("--record").replace(/\.mp4$/, ".marks.json"), JSON.stringify(marks, null, 1));
  }
}
