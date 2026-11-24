// "What left this device": every request that reached the cloud is recorded with its exact payload.
// Cloud payload builders live here too, and a guard refuses any payload that contains the player's words.
import type { GameState, Playbook } from "./types";
import type { Summary } from "./game";

export interface LedgerEntry {
  at: string;
  feature: string;
  mode: string;
  model: string;
  source: "in_cloud" | "on_device";
  bytes: number;
  payload: string;
  failed?: string; // the request reached Google but returned an error; its data still left the device
}

export class Ledger {
  entries: LedgerEntry[] = [];
  private listeners: (() => void)[] = [];
  add(e: Omit<LedgerEntry, "at" | "bytes">): void {
    this.entries.unshift({ ...e, at: new Date().toISOString(), bytes: new TextEncoder().encode(e.payload).length });
    this.listeners.forEach((f) => f());
  }
  cloudCount(): number { return this.entries.filter((e) => e.source === "in_cloud").length; }
  cloudBytes(): number { return this.entries.filter((e) => e.source === "in_cloud").reduce((a, e) => a + e.bytes, 0); }
  onChange(f: () => void): void { this.listeners.push(f); }
}

export class PrivacyError extends Error {}

/** Refuses a cloud payload that holds any part of a private text (a real message the person checked):
 *  any run of six words from it, or the whole of it when it is shorter. */
export function assertNotPrivate(payload: string, privateText: string | null): void {
  if (!privateText) return;
  const p = ` ${squash(payload)} `;
  const words = squash(privateText).split(" ").filter(Boolean);
  const n = Math.min(6, words.length);
  for (let i = 0; i + n <= words.length; i++) {
    const run = words.slice(i, i + n).join(" ");
    if (run.length >= 8 && p.includes(` ${run} `)) throw new PrivacyError("payload contains part of the message you checked");
  }
}

const squash = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Throws if the payload contains anything the player typed or revealed. */
export function assertNoPlayerData(payload: string, s: GameState | null): void {
  if (!s) return;
  const p = squash(payload);
  for (const t of s.turns) {
    if (t.from !== "player") continue;
    const q = squash(t.text);
    if (q.length >= 6 && p.includes(q)) throw new PrivacyError("payload contains a player message");
  }
  for (const r of s.reveals) {
    for (const key of revealKeys(r.text)) {
      if (new RegExp(`\\b${key.replace(/[.*+?^${}()|[\]\\$]/g, "\\$&")}\\b`).test(p)) throw new PrivacyError(`payload contains a revealed ${r.kind}`);
    }
  }
}

const COMMON = new Set(["i", "im", "my", "me", "the", "a", "an", "and", "in", "at", "with", "live", "living", "from", "am", "is", "are", "have", "bank", "banks", "of", "to", "on"]);

/** The distinctive parts of a revealed detail: names, places, numbers (e.g. "Lakewood", "wells fargo", "40 000"). */
export function revealKeys(text: string): string[] {
  const keys = new Set<string>();
  const whole = squash(text);
  if (whole.length >= 3) keys.add(whole);
  for (const m of text.match(/\b[A-Z][a-zA-Z]{2,}(?:\s+[A-Z][a-zA-Z]{2,})*/g) ?? []) {
    const k = squash(m);
    if (!COMMON.has(k)) keys.add(k);
  }
  for (const m of text.match(/\d[\d,.]{2,}/g) ?? []) keys.add(squash(m));
  return [...keys].filter((k) => k.length >= 3 && !COMMON.has(k));
}

/** The debrief sends only public facts: scenario type, which red flags were missed, the grade, the language. */
/** Small models sometimes leave template slots ("Hola [Name],"): drop them and the space before them. */
export function cleanDebrief(text: string): string {
  return text.replace(/[ \t]*\[[^\]\n(){}]{1,24}\](?!\()/g, "").replace(/[ \t]+([,.!?;:])/g, "$1").trim();
}

export function debriefPayload(pb: Playbook, sum: Summary, language: string): string {
  const shown = sum.flags.filter((f) => f.shownAt !== null);
  return [
    `Write a short, warm debrief for an older adult who just finished a scam-awareness practice chat.`,
    `Language: ${language}. Use simple words and short sentences. At most 120 words.`,
    `Scam type: ${pb.kind.replace(/\s*\(.*?\)/g, "")}.`, // nicknames like "pig butchering" get translated word for word
    sum.outcome.kind === "lost"
      ? `Result: the player FELL FOR the scam: "${sum.outcome.reason}" This happened at step ${sum.stageReached} of ${sum.totalStages}; the money or access request starts at step ${sum.firstAskStage}. Say plainly and kindly that the scammer got them this time, and that practice is how people learn the signs.`
      : `Result: the player did NOT fall for the scam: "${sum.outcome.reason}" They reached step ${sum.stageReached} of ${sum.totalStages}. Praise them.`,
    `Warning signs that appeared before the end: ${shown.map((f) => `${f.label} (${f.explain})`).join("; ") || "none"}.`,
    `Official advice to include, in your own words: ${pb.tips.map((t) => t.text).join(" ")}`,
    `You don't know their name: no placeholders like [Name]. Do not invent statistics, phone numbers or links.`,
    `End with one sentence in ${language} telling them to report scams at ic3.gov.`,
  ].join("\n");
}

