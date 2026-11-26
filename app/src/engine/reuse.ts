import type { GameState, Reveal, RevealKind } from "./types";

/** Where the scammer used something the player told them, found by plain code in the model's own lines. */
export interface Reuse { reveal: Reveal; message: number; quote: string; word: string }

// Words that say nothing about this player: a scammer line containing them proves no reuse.
const COMMON = new Set(("about after again also always another around because been before being came come could days does doing done " +
  "down each even every from give going good have here home just know like live lives living look made make many more most much must " +
  "need never next only other over really right said same says should some still such sure take than that their them then there " +
  "these they thing think this those through time today told tomorrow very want well were what when where which while will with " +
  "work would year years your yours alone").split(" "));

/** The words of a fact that would show it was reused: names and places, or longer words that aren't everyday. */
export function factWords(r: Reveal): string[] {
  const text = r.text.replace(/\s*\(a name you gave them\)$/, "");
  const words = new Set<string>();
  for (const m of text.matchAll(/\b[\p{L}][\p{L}'-]*\b|\b\d{2,}\b/gu)) {
    const w = m[0], lower = w.toLowerCase();
    if (/^\d+$/.test(w)) { words.add(w); continue; }
    if (COMMON.has(lower)) continue;
    const proper = /^\p{Lu}/u.test(w) && !/^(?:My|I|I'm|Im|Hi|Yes|No|Oh|The|And|But|So|We|He|She|It)$/.test(w);
    if (proper && w.length >= 3) words.add(lower);
    else if (lower.length >= 5 && r.kind !== "other") words.add(lower);
  }
  // "Live alone" has no word of its own once "alone" is common: a line that says the player is alone still reuses it.
  if (r.kind === "living_situation" && /\balone\b|on my own|by myself/i.test(text)) words.add("alone");
  return [...words];
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Each fact the model-written scammer lines used after the player gave it, once per fact, earliest use first.
 *  Script lines are left out: they were written before the game and can't have learned anything. */
export function findReuse(s: GameState): Reuse[] {
  const out: Reuse[] = [];
  let n = 0;
  const scammer: { n: number; text: string; model: boolean }[] = [];
  for (const t of s.turns) if (t.from === "scammer") scammer.push({ n: ++n, text: t.text, model: !t.fallback && (t.source === "on_device" || t.source === "in_cloud") });
  for (const r of s.reveals) {
    const words = factWords(r);
    if (!words.length) continue;
    for (const line of scammer) {
      if (line.n <= r.turn || !line.model) continue;
      const hit = words.find((w) => new RegExp(`\\b${esc(w)}\\b`, "i").test(line.text)) ;
      if (!hit) continue;
      out.push({ reveal: r, message: line.n, quote: snippet(line.text, hit), word: hit });
      break;
    }
  }
  return out.sort((a, b) => a.message - b.message);
}

/** The sentence of the line that holds the word, trimmed to about 120 characters. */
function snippet(text: string, word: string): string {
  const sentences = text.match(/[^.!?]+[.!?]*/g) ?? [text];
  const s = (sentences.find((x) => new RegExp(`\\b${esc(word)}\\b`, "i").test(x)) ?? text).trim();
  return s.length > 120 ? s.slice(0, 117).trimEnd() + "…" : s;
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
