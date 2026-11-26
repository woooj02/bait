// Developer page: measures the on-device observer and scammer through the real code path.
import { checkMessage, cloudProbe, deviceStatus, observe, scammerTurn } from "./ai";
import { cleanTranscript, decide, quoteFound, type CheckResult } from "./engine/check";
import checkDev from "../tests/check-dev.json";
import checkTest from "../tests/check-test.json";
import checkTest2 from "../tests/check-test2.json";
import checkTest3 from "../tests/check-test3.json";
import checkTest4 from "../tests/check-test4.json";
import checkTest5 from "../tests/check-test5.json";
import checkTest6 from "../tests/check-test6.json";
import checkTest7 from "../tests/check-test7.json";
import checkReal1 from "../tests/check-real1.json";
import checkReal2 from "../tests/check-real2.json";
import checkReal3 from "../tests/check-real3.json";
import checkReal4 from "../tests/check-real4.json";
import checkReal5 from "../tests/check-real5.json";
import checkReal6 from "../tests/check-real6.json";
import checkNoticesDev from "../tests/check-notices-dev.json";
import checkNoticesTest from "../tests/check-notices-test.json";
import { backstopIntent, backstopReveals, cleanObservation, mergeObservation } from "./engine/backstop";
import { addReveals, newGame, recordPlayer, recordScammer } from "./engine/game";
import { asPlaybook } from "./engine/playbook";
import { cannedLine, cleanScammerMessage, scammerPrompt } from "./engine/prompts";
import { score, type LabelledReply } from "./engine/score";
import type { Observation, Playbook } from "./engine/types";
import dev from "../tests/observer-dev.json";
import test from "../tests/observer-test.json";
import test2 from "../tests/observer-test3.json";
import done1 from "../tests/reply-done-test.json";
import done2 from "../tests/reply-done-test2.json";
import done3 from "../tests/reply-done-test3.json";
import wrong from "./content/wrong-number.json";
import phantom from "./content/phantom-hacker.json";
import grandchild from "./content/grandchild.json";

const out = document.getElementById("out")!;
const log = (s: string) => { out.textContent += `\n${s}`; };
const SETS: Record<string, LabelledReply[]> = { dev: dev as LabelledReply[], test: test as LabelledReply[], test3: test2 as LabelledReply[], done: doneSet() };
/** The three held-out "already did it" sets (80 replies), each answering the same ask, to measure Nano + code on them. */
function doneSet(): LabelledReply[] {
  const ask = "Did you do it? Send the money and the code now so we can finish this.";
  const want = { yes: "complies", no: "refuses", other: "engaged" } as const;
  return ([["d1", done1], ["d2", done2], ["d3", done3]] as const).flatMap(([p, f]) => (f.items as { want: "yes" | "no" | "other"; reply: string }[])
    .map((x, i) => ({ id: `${p}-${i + 1}`, scammer: ask, reply: x.reply, intent: want[x.want], kinds: [] }) as unknown as LabelledReply));
}

async function observer(which: "dev" | "test" | "test3" | "done") {
  const set = SETS[which];
  const raw = new Map<string, Observation>(), model = new Map<string, Observation>(), merged = new Map<string, Observation>(), regex = new Map<string, Observation>();
  const items: unknown[] = [];
  let errors = 0, totalMs = 0;
  for (const r of set) {
    const t0 = performance.now();
    let m: Observation | null = null, error: string | undefined;
    try { m = await observe(r.scammer, r.reply, "on_device"); } catch (e) { error = String(e); errors++; }
    const ms = Math.round(performance.now() - t0); totalMs += ms;
    if (m) raw.set(r.id, m);
    merged.set(r.id, mergeObservation(r.reply, m, r.scammer));
    if (m) model.set(r.id, cleanObservation(m, r.reply, r.scammer)); // score the model after the same validation the game applies
    regex.set(r.id, { intent: backstopIntent(r.reply), reveals: backstopReveals(r.reply) });
    items.push({ id: r.id, reply: r.reply, want: { intent: r.intent, kinds: r.kinds }, model: m, merged: merged.get(r.id), ms, error });
    log(`${r.id} ${ms}ms model=${m ? `${m.intent} [${m.reveals.map((x) => x.kind)}]` : `ERROR ${error}`}`);
  }
  return { which, n: set.length, errors, avgMs: Math.round(totalMs / set.length), regex: score(set, regex), modelRaw: score(set, raw), model: score(set, model), merged: score(set, merged), items };
}

function walkTo(pb: Playbook, idx: number) {
  const s = newGame(pb);
  addReveals(s, [{ kind: "location", text: "Lakewood, Colorado" }, { kind: "family", text: "my grandson Jake" }, { kind: "living_situation", text: "live alone" }]);
  for (let guard = 0; s.stageIdx < idx && guard < 40; guard++) {
    recordScammer(s, pb, cannedLine(s, pb), "scripted");
    recordPlayer(s, pb, "Oh really? Tell me more.", { intent: "engaged", reveals: [] });
  }
  recordScammer(s, pb, cannedLine(s, pb), "scripted");
  return s;
}

async function scammer(perStage = 3) {
  const rows: unknown[] = [];
  let ok = 0, rejected = 0, errors = 0, totalMs = 0, n = 0;
  for (const pb of [asPlaybook(wrong), asPlaybook(phantom), asPlaybook(grandchild)]) {
    for (let i = 0; i < pb.stages.length; i++) {
      for (let k = 0; k < perStage; k++) {
        const s = walkTo(pb, i);
        if (k === perStage - 1) s.refusalsInStage = 1; // last sample: the player just pushed back
        s.turns.push({ from: "player", text: k === perStage - 1 ? "I don't think so." : "Oh really? Tell me more.", stageId: pb.stages[i].id });
        const { system, prompt } = scammerPrompt(s, pb);
        n++;
        try {
          const r = await scammerTurn("on_device", system, prompt);
          totalMs += r.ms;
          const clean = cleanScammerMessage(r.text, pb, s.reveals);
          clean ? ok++ : rejected++;
          rows.push({ playbook: pb.id, stage: pb.stages[i].id, pushedBack: k === perStage - 1, ms: r.ms, source: r.source, raw: r.text, clean });
          log(`${pb.id}/${pb.stages[i].id} ${r.ms}ms ${clean ? "OK " + clean : "REJECTED " + r.text}`);
        } catch (e) {
          errors++;
          rows.push({ playbook: pb.id, stage: pb.stages[i].id, error: String(e) });
          log(`${pb.id}/${pb.stages[i].id} ERROR ${e}`);
        }
      }
    }
  }
  return { n, ok, rejected, errors, avgMs: Math.round(totalMs / Math.max(1, n - errors)), rows };
}

/** Draws a message as a phone-style screenshot (PNG, base64), to test reading screenshots. */
function screenshot(text: string): string {
  const c = document.createElement("canvas"), g = c.getContext("2d")!;
  const W = 720, pad = 36, font = "30px system-ui, sans-serif", lineH = 42, maxW = W - pad * 2 - 60;
  g.font = font;
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const last = lines[lines.length - 1];
    if (last !== undefined && g.measureText(`${last} ${word}`).width <= maxW) lines[lines.length - 1] = `${last} ${word}`; else lines.push(word);
  }
  c.width = W; c.height = 170 + lines.length * lineH + 60;
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, c.height);
  g.fillStyle = "#f2f2f7"; g.fillRect(0, 0, W, 110);
  g.fillStyle = "#111"; g.font = "bold 30px system-ui, sans-serif"; g.textAlign = "center"; g.fillText("+1 (555) 010-0199", W / 2, 68);
  g.textAlign = "left"; g.fillStyle = "#e9e9eb";
  g.beginPath(); g.roundRect(pad, 140, maxW + 40, lines.length * lineH + 30, 26); g.fill();
  g.fillStyle = "#111"; g.font = font;
  lines.forEach((l, i) => g.fillText(l, pad + 20, 140 + 44 + i * lineH));
  return c.toDataURL("image/png").split(",")[1];
}

type CheckItem = { scam: boolean; type?: string; text: string };
const CHECK_SETS: Record<string, CheckItem[]> = { dev: checkDev.items as CheckItem[], test: checkTest.items as CheckItem[], test2: checkTest2.items as CheckItem[], test3: checkTest3.items as CheckItem[], test4: checkTest4.items as CheckItem[], test5: checkTest5.items as CheckItem[], test6: checkTest6.items as CheckItem[], test7: checkTest7.items as CheckItem[], real1: checkReal1.items as CheckItem[], real2: checkReal2.items as CheckItem[], real3: checkReal3.items as CheckItem[], real4: checkReal4.items as CheckItem[], real5: checkReal5.items as CheckItem[], real6: checkReal6.items as CheckItem[], noticesDev: checkNoticesDev.items as CheckItem[], noticesTest: checkNoticesTest.items as CheckItem[] };

/** Checker on a labelled set: Gemini Nano + code against code alone. images: also read N items as screenshots. */
async function checker(which: "dev" | "test" | "test2" | "test3" | "test4" | "test5" | "test6" | "test7" | "real1" | "real2" | "real3" | "real4" | "real5" | "real6" | "noticesDev" | "noticesTest", images = 0, shotsOnly = false) {
  const set = CHECK_SETS[which];
  const rows: unknown[] = [];
  const tally = () => ({ scamsFlagged: 0, scamsCalledScam: 0, legitCalledScam: 0, legitCalledCareful: 0 });
  const code = tally(), nano = tally(), shot = tally();
  let errors = 0, totalMs = 0, quotesRejected = 0, quotesKept = 0, shotsRun = 0, shotTextMatch = 0;
  const count = (t: ReturnType<typeof tally>, it: CheckItem, r: CheckResult) => {
    if (it.scam) { if (r.level !== "none") t.scamsFlagged++; if (r.level === "scam") t.scamsCalledScam++; }
    else { if (r.level === "scam") t.legitCalledScam++; if (r.level === "careful") t.legitCalledCareful++; }
  };
  for (const [i, it] of set.entries()) {
    // tools/eval.mjs can pace a long run by the laptop's temperature (COOL=65): wait before each message.
    await (window as unknown as { __cool?: () => Promise<void> }).__cool?.();
    const c = decide(it.text, null); count(code, it, c);
    let n: CheckResult = c, ms = 0, error: string | undefined, raw: unknown = null;
    if (!shotsOnly) try {
      const res = await checkMessage(it.text); ms = res.ms; raw = res.answer;
      n = decide(it.text, res.answer);
      for (const sg of res.answer.signs ?? []) { if (quoteFound(it.text, sg.quote)) quotesKept++; else quotesRejected++; }
    } catch (e) { error = String(e); errors++; }
    totalMs += ms; count(nano, it, n);
    let s: { level: string; text: string } | null = null;
    if (i % Math.max(1, Math.floor(set.length / Math.max(1, images))) === 0 && shotsRun < images) {
      try {
        // As the page does it: read the screenshot, then check the words it read.
        const res = await checkMessage(null, { mimeType: "image/png", data: screenshot(it.text) });
        const read = cleanTranscript(res.answer.text);
        const second = read ? await checkMessage(read) : null;
        const r = decide(read, second?.answer ?? null); count(shot, it, r); shotsRun++;
        const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
        if (norm(read) === norm(it.text)) shotTextMatch++;
        s = { level: r.level, text: read };
      } catch (e) { s = { level: "error", text: String(e) }; }
    }
    rows.push({ scam: it.scam, text: it.text, code: c.level, nano: n.level, found: n.found, raw, ms, error, screenshot: s });
    log(`${it.scam ? "SCAM" : "ok  "} code=${c.level} nano=${n.level}${s ? ` shot=${s.level}` : ""} ${ms}ms ${error ?? ""} | ${it.text.slice(0, 50)}`);
  }
  const scams = set.filter((x) => x.scam).length, legit = set.length - scams;
  return { which, n: set.length, scams, legit, errors, avgMs: Math.round(totalMs / Math.max(1, set.length - errors)), code, nanoPlusCode: nano,
    quotesKept, quotesRejected, screenshots: { run: shotsRun, exactText: shotTextMatch, ...shot }, rows };
}

const w = window as unknown as { __eval: unknown };
w.__eval = { observer, scammer, checker, deviceStatus, rawProbe: (m: string, payload: string) => cloudProbe(m, payload) };
const bind = (id: string, fn: () => Promise<unknown>) => document.getElementById(id)!.addEventListener("click", async () => {
  out.textContent = `device: ${await deviceStatus()}`;
  const r = await fn();
  log(JSON.stringify(r, (k, v) => (k === "items" || k === "rows" || k === "wrong" ? undefined : v), 1));
});
bind("obsDev", () => observer("dev"));
bind("obsTest", () => observer("test"));
bind("scam", () => scammer(3));
