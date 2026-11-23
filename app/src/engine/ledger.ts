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
export function debriefPayload(pb: Playbook, sum: Summary, language: string): string {
  const shown = sum.flags.filter((f) => f.shownAt !== null);
  return [
    `Write a short, warm debrief for an older adult who just finished a scam-awareness practice chat.`,
    `Language: ${language}. Use simple words and short sentences. At most 120 words.`,
    `Scam type: ${pb.kind}.`,
    `Result: ${sum.grade} (${sum.outcome.kind === "lost" ? "they were caught" : "they stopped it"}, at step ${sum.stageReached} of ${sum.totalStages}; the money or access request starts at step ${sum.firstAskStage}).`,
    `Warning signs that appeared before the end: ${shown.map((f) => `${f.label} (${f.explain})`).join("; ") || "none"}.`,
    `Official advice to include, in your own words: ${pb.tips.map((t) => t.text).join(" ")}`,
    `Do not invent statistics, phone numbers or links. End with: report scams at ic3.gov.`,
  ].join("\n");
}

/** Turns a public scam alert into a playable script. Only the alert text is sent. */
export function drillPayload(alertText: string): string {
  return [
    `You design a scenario for "Bait", a scam-awareness practice game for older adults.`,
    `Read this public scam alert and turn it into a playbook that a scammer character will follow, stage by stage.`,
    `Rules:`,
    `- 4 to 6 stages, in the order the real scam unfolds; at least one stage with "isAsk": true where the money or access request happens.`,
    `- Each stage: id (short, lowercase), day (like "Monday" or "Two days later"), minTurns 1-2, maxTurns 2-4, the red flag ids it shows, a goal for the actor, 2-3 tactics, and 2 realistic canned text messages.`,
    `- 4 to 8 red flags, each with id, short label and a one-sentence explanation based on the alert.`,
    `- 3 or 4 tips taken from the alert's own advice; source = the alert's name.`,
    `- Use only fictional names. The only link allowed is "${"<name>"}.example" in fictional.link. No phone numbers. No real companies, banks or agencies by name.`,
    `- opener: the first text message the player receives.`,
    ``,
    `ALERT:`,
    alertText.slice(0, 6000),
  ].join("\n");
}

export const playbookSchema = {
  type: "object",
  properties: {
    id: { type: "string" },
    title: { type: "string" },
    subtitle: { type: "string" },
    kind: { type: "string" },
    persona: { type: "object", properties: { name: { type: "string" }, style: { type: "string" } }, required: ["name", "style"] },
    opener: { type: "string" },
    fictional: {
      type: "object",
      properties: { app: { type: "string" }, link: { type: "string" }, relative: { type: "string" } },
      required: ["app", "link", "relative"],
    },
    stages: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" }, label: { type: "string" }, day: { type: "string" }, minTurns: { type: "integer" }, maxTurns: { type: "integer" },
          flags: { type: "array", items: { type: "string" } }, goal: { type: "string" },
          tactics: { type: "array", items: { type: "string" } }, canned: { type: "array", items: { type: "string" } },
          isAsk: { type: "boolean" },
        },
        required: ["id", "day", "minTurns", "maxTurns", "flags", "goal", "tactics", "canned", "isAsk"],
      },
    },
    flags: {
      type: "array",
      items: { type: "object", properties: { id: { type: "string" }, label: { type: "string" }, explain: { type: "string" } }, required: ["id", "label", "explain"] },
    },
    tips: {
      type: "array",
      items: { type: "object", properties: { text: { type: "string" }, source: { type: "string" } }, required: ["text", "source"] },
    },
  },
  required: ["id", "title", "subtitle", "kind", "persona", "opener", "fictional", "stages", "flags", "tips"],
} as const;
