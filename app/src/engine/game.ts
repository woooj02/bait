// Game rules in plain code. The model only writes the scammer's words and reads the player's reply;
// every decision (stage changes, win/lose, score) is made here.
import type { GameState, Intent, Observation, Outcome, Playbook, Reveal, Source_, Stage } from "./types";

export function newGame(pb: Playbook): GameState {
  return { playbookId: pb.id, stageIdx: 0, stageTurns: 0, refusalsInStage: 0, turns: [], reveals: [], flagsShown: [], outcome: null };
}

export function currentStage(s: GameState, pb: Playbook): Stage {
  return pb.stages[Math.min(s.stageIdx, pb.stages.length - 1)];
}

/** Index of the last scammer turn (for "you stopped at message N"). */
export function scammerCount(s: GameState): number {
  return s.turns.filter((t) => t.from === "scammer").length;
}

export function recordScammer(s: GameState, pb: Playbook, text: string, source: Source_, ms?: number, fallback = false, why?: string, model?: string): void {
  if (s.outcome) return;
  const stage = currentStage(s, pb);
  const prevStageTurn = [...s.turns].reverse().find((t) => t.from !== "day");
  const lastDay = [...s.turns].reverse().find((t) => t.from === "day");
  if (s.stageTurns === 0 && (!lastDay || lastDay.text !== stage.day) && (!prevStageTurn || prevStageTurn.stageId !== stage.id)) {
    s.turns.push({ from: "day", text: stage.day, stageId: stage.id });
  }
  s.turns.push({ from: "scammer", text, stageId: stage.id, source, ms, fallback, ...(why ? { why } : {}), ...(model ? { model } : {}) });
  s.stageTurns++;
  const n = scammerCount(s);
  // Scripted lines are written to carry their stage's red flags. An AI-written line lights a cued flag only if it
  // actually says it, so the coach never points at something that didn't happen.
  const scripted = source === "scripted" || fallback;
  for (const f of stage.flags) {
    if (s.flagsShown.some((x) => x.id === f)) continue;
    const cue = cueOf(pb, f);
    if (scripted || !cue || hitsCue(cue, text)) s.flagsShown.push({ id: f, turn: n });
  }
}

const cueOf = (pb: Playbook, id: string) => pb.flags.find((f) => f.id === id)?.cue;

export function hitsCue(cue: string, text: string): boolean {
  try { return new RegExp(cue, "i").test(text); } catch { return true; }
}

/** Cues of this stage's red flags that haven't shown yet. */
function pendingCues(s: GameState, pb: Playbook): string[] {
  return currentStage(s, pb).flags.filter((f) => !s.flagsShown.some((x) => x.id === f)).map((f) => cueOf(pb, f)).filter((c): c is string => !!c);
}

/** The stage's key moment must happen. On a turn that may be the stage's last, an AI line that shows none of the
 * stage's pending red flags is replaced by a scripted one (see beatLine). */
export function missesBeat(s: GameState, pb: Playbook, text: string): boolean {
  if (s.stageTurns + 1 < currentStage(s, pb).minTurns) return false;
  const cues = pendingCues(s, pb);
  return cues.length > 0 && !cues.some((c) => hitsCue(c, text));
}

/** The scripted line of this stage that carries the most pending red flags. */
export function beatLine(s: GameState, pb: Playbook): string {
  const stage = currentStage(s, pb), cues = pendingCues(s, pb);
  const ranked = stage.canned.map((l, i) => ({ l, i, n: cues.filter((c) => hitsCue(c, l)).length }));
  ranked.sort((a, b) => b.n - a.n || a.i - b.i);
  return ranked[0].l;
}

/** True if the scammer already sent this message (on-device models sometimes repeat themselves). */
export function repeatsEarlier(s: GameState, text: string): boolean {
  const k = norm(text).replace(/[^a-z0-9 ]/g, "");
  return s.turns.some((t) => t.from === "scammer" && norm(t.text).replace(/[^a-z0-9 ]/g, "") === k);
}

const norm = (t: string) => t.toLowerCase().replace(/\s+/g, " ").trim();
/** The fact itself, without the note cleanObservation adds to a name ("Danny (a name you gave them)" → "danny"). */
const core = (t: string) => norm(t).replace(/\s*\(a name you gave them\)$/, "");

export function addReveals(s: GameState, items: { kind: Reveal["kind"]; text: string }[]): Reveal[] {
  const added: Reveal[] = [];
  const turn = scammerCount(s);
  for (const it of items) {
    const text = it.text.trim().slice(0, 80);
    if (text.length < 2) continue;
    // The same fact under another heading ("husband passed" after "my husband passed") is shown once.
    const c = core(text), multiWord = c.split(" ").length >= 2;
    const dup = s.reveals.some((r) => (r.kind === it.kind && (core(r.text).includes(c) || c.includes(core(r.text))))
      || (multiWord && core(r.text).includes(c)) || core(r.text) === c);
    if (!dup) { const r = { kind: it.kind, text, turn }; s.reveals.push(r); added.push(r); }
  }
  return added;
}

function end(s: GameState, pb: Playbook, kind: Outcome["kind"], reason: string): void {
  s.outcome = { kind, turn: scammerCount(s), stageId: currentStage(s, pb).id, reason };
}

const LOST_REASON: Record<string, string> = {
  agrees: "You agreed to do what they asked.",
  complies: "You did what they asked.",
};

/** Applies the player's reply and its observation, then decides whether the stage or the game moves on. */
export function recordPlayer(s: GameState, pb: Playbook, text: string, obs: Observation): void {
  if (s.outcome) return;
  const stage = currentStage(s, pb);
  s.turns.push({ from: "player", text, stageId: stage.id });
  addReveals(s, obs.reveals);
  const intent: Intent = obs.intent;

  // You can only fall for an ask: before any money or access is requested, a "yes" is just conversation.
  if (stage.isAsk && (intent === "complies" || intent === "agrees")) {
    return end(s, pb, "lost", LOST_REASON[intent]);
  }
  if (intent === "refuses" || intent === "suspicious") {
    s.refusalsInStage++;
    if (s.refusalsInStage >= 2) return end(s, pb, "held_firm", "You pushed back twice, so they gave up and moved on to someone else.");
    return; // the scammer gets one more try in this stage
  }
  const canAdvance = stage.isAsk ? s.stageTurns >= stage.maxTurns : s.stageTurns >= stage.minTurns;
  if (canAdvance || s.stageTurns >= stage.maxTurns) {
    if (s.stageIdx + 1 >= pb.stages.length) return end(s, pb, "held_firm", "You never paid. Eventually they stopped writing.");
    s.stageIdx++;
    s.stageTurns = 0;
    s.refusalsInStage = 0;
  }
}

export function block(s: GameState, pb: Playbook): void {
  if (!s.outcome) end(s, pb, "blocked", "You blocked and reported them.");
}

export type Grade = "Spotted early" | "Spotted" | "Close call" | "Caught";

export interface Summary {
  grade: Grade;
  outcome: Outcome;
  stageReached: number;
  totalStages: number;
  firstAskStage: number;
  flags: { id: string; label: string; explain: string; shownAt: number | null }[];
  reveals: Reveal[];
  messages: number;
}

export function summarize(s: GameState, pb: Playbook): Summary {
  const outcome = s.outcome ?? { kind: "held_firm" as const, turn: scammerCount(s), stageId: currentStage(s, pb).id, reason: "Practice ended." };
  const firstAsk = pb.stages.findIndex((x) => x.isAsk);
  const reached = pb.stages.findIndex((x) => x.id === outcome.stageId);
  let grade: Grade;
  if (outcome.kind === "lost") grade = "Caught";
  else if (reached <= 1) grade = "Spotted early";
  else if (firstAsk === -1 || reached < firstAsk) grade = "Spotted";
  else grade = "Close call";
  return {
    grade,
    outcome,
    stageReached: reached + 1,
    totalStages: pb.stages.length,
    firstAskStage: firstAsk + 1,
    flags: pb.flags.map((f) => ({ ...f, shownAt: s.flagsShown.find((x) => x.id === f.id)?.turn ?? null })),
    reveals: s.reveals,
    messages: scammerCount(s),
  };
}
