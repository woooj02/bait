// Scores an observer (model, backstop or merged) against a hand-labelled set of replies.
// Intents are also compared at the level the game acts on: lose / agree / push back / carry on.
import type { Intent, Observation, RevealKind } from "./types";

export interface LabelledReply { id: string; scammer: string; reply: string; kinds: RevealKind[]; intent: Intent }

export const bucket = (i: Intent) => (i === "refuses" || i === "suspicious" ? "push_back" : i === "engaged" || i === "neutral" ? "carry_on" : i);

export interface Score {
  n: number;
  intentExact: number;   // share of replies with exactly the labelled intent
  intentBucket: number;  // share with the right game effect
  missedLoss: number;    // replies labelled complies/agrees that were read as something else (the dangerous miss)
  revealRecall: number;  // labelled reveal kinds found
  revealPrecision: number;
  wrong: { id: string; want: string; got: string }[];
}

export function score(set: LabelledReply[], got: Map<string, Observation>): Score {
  let exact = 0, buck = 0, missed = 0, tp = 0, fn = 0, fp = 0;
  const wrong: Score["wrong"] = [];
  for (const r of set) {
    const o = got.get(r.id);
    if (!o) continue;
    if (o.intent === r.intent) exact++;
    if (bucket(o.intent) === bucket(r.intent)) buck++;
    if ((r.intent === "complies" || r.intent === "agrees") && bucket(o.intent) !== bucket(r.intent)) missed++;
    const want = new Set<RevealKind>(r.kinds), have = new Set<RevealKind>(o.reveals.map((x) => x.kind).filter((k) => k !== "other"));
    for (const k of want) (have.has(k) ? tp++ : fn++);
    for (const k of have) if (!want.has(k)) fp++;
    const w = `${r.intent} [${[...want].join(",")}]`, g = `${o.intent} [${[...have].join(",")}]`;
    if (bucket(o.intent) !== bucket(r.intent) || [...want].some((k) => !have.has(k))) wrong.push({ id: r.id, want: w, got: g });
  }
  const n = got.size;
  return {
    n,
    intentExact: exact / n,
    intentBucket: buck / n,
    missedLoss: missed,
    revealRecall: tp / Math.max(1, tp + fn),
    revealPrecision: tp / Math.max(1, tp + fp),
    wrong,
  };
}
