import type { GameState, Reveal, RevealKind } from "./types";

/** Where the scammer used something the player told them, found by plain code in the model's own lines. */
export interface Reuse { reveal: Reveal; message: number; quote: string; word: string }

// Words that say nothing about this player: a scammer line containing them proves no reuse.
const COMMON = new Set(("about after again also always another around because been before being came come could days does doing done " +
  "down each even every from give going good have here home just know like live lives living look made make many more most much must " +
  "need never next only other over really right said same says should some still such sure take than that their them then there " +
  "these they thing think this those through time today told tomorrow very want well were what when where which while will with " +
  "work would year years your yours alone").split(" "));
const STARTERS = /^(?:My|I|I'm|Im|Hi|Yes|No|Oh|The|And|But|So|We|He|She|It|Our|Your)$/;
// Names that are also everyday words: at the start of a sentence ("Will you…", "Chase your dreams") they prove nothing.
const AMBIGUOUS = new Set(("will mark bill rose joy hope grace faith may june april august art sky summer dawn chase discover ally regions " +
  "citizens frank rich sunny max pat sue ray victor bob jack penny daisy holly ivy lily iris amber ruby crystal star angel destiny " +
  "harmony honey sandy dale glen brook cliff rod gene guy earl miles drew lane young house church king banks").split(" "));
const STOP = /^(?:my|the|and|but|our|you|your|she|his|her|him|was|are|for|not|has|had|its|i'm|i've|me)$/;
const BANK_CONTEXT = /\b(?:bank|banks|banking|account|accounts|card|cards|branch|checking|savings|balance|deposit|online|app|transfer|money|funds|with|at)\b/i;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** How a line would have to show a fact for it to count as reused. A name or place must keep its capital letter
 *  ("Chase", not "chase quick profits"); an everyday word must be said as the player's ("your savings", not "Savings
 *  matter to everyone") or as two words the player used together ("retired teacher"). An independent audit
 *  (2026-11-25) found the looser first version presenting word overlap as personal reuse. */
interface Cue { word: string; re: RegExp; proper: boolean }
export function factCues(r: Reveal): Cue[] {
  const text = r.text.replace(/\s*\(a name you gave them\)$/, "");
  const cues: Cue[] = [];
  const tokens = [...text.matchAll(/[\p{L}][\p{L}'-]*|\d{2,}/gu)].map((m) => m[0]);
  for (const w of tokens) {
    if (/^\p{Lu}/u.test(w) && !STARTERS.test(w) && w.length >= 3) cues.push({ word: w.toLowerCase(), re: new RegExp(`(?<![\\p{L}])${esc(w)}(?![\\p{L}])`, "u"), proper: true });
    else if (/^\p{Ll}/u.test(w) && w.length >= 4 && !COMMON.has(w)) cues.push({ word: w, re: new RegExp(`\\byour (?:[a-z]+ )?${esc(w)}\\b`, "i"), proper: false });
  }
  // Two words the player said together, neither an everyday word: "retired teacher", "taught school", "30 years".
  for (let i = 0; i + 1 < tokens.length; i++) {
    const [a, b] = [tokens[i].toLowerCase(), tokens[i + 1].toLowerCase()];
    if (/^\p{Lu}/u.test(tokens[i]) || /^\p{Lu}/u.test(tokens[i + 1])) continue; // names and places are cues on their own
    if (COMMON.has(a) || COMMON.has(b) || STOP.test(a) || STOP.test(b) || a.length < 3 || b.length < 3) continue;
    cues.push({ word: `${a} ${b}`, re: new RegExp(`\\b${esc(a)} ${esc(b)}\\b`, "i"), proper: false });
  }
  if (r.kind === "living_situation" && /\balone\b|on my own|by myself/i.test(text))
    cues.push({ word: "alone", re: /\byou(?:'re| are)?(?: \w+){0,2} (?:alone|on your own|by yourself)\b|\bon your own\b|\bby yourself\b|\bliv(?:e|ing) alone\b/i, proper: false });
  return cues;
}

/** The fact's words that would show it was reused (for tests and the debrief's label). */
export const factWords = (r: Reveal): string[] => [...new Set(factCues(r).map((c) => c.word))];

/** True if the cue shows in this sentence the way it has to. */
function shows(c: Cue, sentence: string, kind: RevealKind): boolean {
  const m = c.re.exec(sentence);
  if (!m) return false;
  if (!c.proper) return true;
  const atStart = !/[\p{L}\d]/u.test(sentence.slice(0, m.index));
  if (atStart && (AMBIGUOUS.has(c.word) || COMMON.has(c.word))) return false;
  if (kind === "bank" && !BANK_CONTEXT.test(sentence.slice(0, m.index) + sentence.slice(m.index + m[0].length))) return false;
  return true;
}

const sentencesOf = (text: string) => (text.match(/[^.!?]+[.!?]*/g) ?? [text]).map((x) => x.trim()).filter(Boolean);

/** Each fact the model-written scammer lines used after the player gave it, once per fact, earliest use first.
 *  Script lines are left out: they were written before the game and can't have learned anything. */
export function findReuse(s: GameState): Reuse[] {
  const out: Reuse[] = [];
  let n = 0;
  const scammer: { n: number; text: string; model: boolean }[] = [];
  for (const t of s.turns) if (t.from === "scammer") scammer.push({ n: ++n, text: t.text, model: !t.fallback && (t.source === "on_device" || t.source === "in_cloud") });
  for (const r of s.reveals) {
    const cues = factCues(r);
    if (!cues.length) continue;
    found: for (const line of scammer) {
      if (line.n <= r.turn || !line.model) continue;
      for (const sentence of sentencesOf(line.text)) for (const c of cues) {
        if (!shows(c, sentence, r.kind)) continue;
        out.push({ reveal: r, message: line.n, quote: sentence.length > 120 ? sentence.slice(0, 117).trimEnd() + "…" : sentence, word: c.word });
        break found;
      }
    }
  }
  return out.sort((a, b) => a.message - b.message);
}

/** How real scammers use each kind of detail, in the FBI's words where it says so. */
export const MISUSE: Record<RevealKind, { text: string; source: string }> = {
  family: { text: "Names of family members make a fake emergency sound real: \"Grandma, it's Tyler.\" The FBI suggests a secret family word to check who is really asking.", source: "FBI I-120324-PSA" },
  living_situation: { text: "Grandparent scams send a courier to collect cash in person at the victim's home.", source: "FBI I-111723-PSA" },
  bank: { text: "Phantom hacker scams find out which account holds the most, then target that one.", source: "FBI I-091223-PSA" },
  money: { text: "Phantom hacker scams ask about your accounts to find the most valuable one to target.", source: "FBI I-091223-PSA" },
  name: { text: "Scammers use personal details you share to build a convincing story.", source: "FBI I-111723-PSA" },
  location: { text: "Scammers use personal details you share to build a convincing story.", source: "FBI I-111723-PSA" },
  age: { text: "Scammers use personal details you share to build a convincing story.", source: "FBI I-111723-PSA" },
  contact: { text: "Never share sensitive information with people you have met only online or over the phone.", source: "FBI I-120324-PSA" },
  health: { text: "Scammers use personal details you share to build a convincing story.", source: "FBI I-111723-PSA" },
  work: { text: "Scammers use personal details you share to build a convincing story.", source: "FBI I-111723-PSA" },
  other: { text: "Scammers use personal details you share to build a convincing story.", source: "FBI I-111723-PSA" },
};
