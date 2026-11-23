// Developer page: measures the on-device observer and scammer through the real code path.
import { cloudProbe, deviceStatus, observe, scammerTurn } from "./ai";
import { backstopIntent, backstopReveals, cleanObservation, mergeObservation } from "./engine/backstop";
import { addReveals, newGame, recordPlayer, recordScammer } from "./engine/game";
import { asPlaybook } from "./engine/playbook";
import { cannedLine, cleanScammerMessage, scammerPrompt } from "./engine/prompts";
import { score, type LabelledReply } from "./engine/score";
import type { Observation, Playbook } from "./engine/types";
import dev from "../tests/observer-dev.json";
import test from "../tests/observer-test.json";
import test2 from "../tests/observer-test3.json";
import wrong from "./content/wrong-number.json";
import phantom from "./content/phantom-hacker.json";
import grandchild from "./content/grandchild.json";

const out = document.getElementById("out")!;
const log = (s: string) => { out.textContent += `\n${s}`; };
const SETS: Record<string, LabelledReply[]> = { dev: dev as LabelledReply[], test: test as LabelledReply[], test3: test2 as LabelledReply[] };

async function observer(which: "dev" | "test" | "test3") {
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

const w = window as unknown as { __eval: unknown };
w.__eval = { observer, scammer, deviceStatus, rawProbe: (m: string, payload: string) => cloudProbe(m, payload) };
const bind = (id: string, fn: () => Promise<unknown>) => document.getElementById(id)!.addEventListener("click", async () => {
  out.textContent = `device: ${await deviceStatus()}`;
  const r = await fn();
  log(JSON.stringify(r, (k, v) => (k === "items" || k === "rows" || k === "wrong" ? undefined : v), 1));
});
bind("obsDev", () => observer("dev"));
bind("obsTest", () => observer("test"));
bind("scam", () => scammer(3));
