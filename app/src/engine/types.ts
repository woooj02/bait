/** cue: a pattern the scammer's words must match for an AI-written line to light this flag. Without one, the flag
 * lights when its stage starts (for facts about the situation, like an unknown number). */
export interface RedFlag { id: string; label: string; explain: string; cue?: string }
export interface Stage {
  id: string;
  label?: string;
  /** Who writes in this stage, if not the scenario's main character (for example a "lawyer" taking over). */
  persona?: { name: string; style: string };
  day: string;
  minTurns: number;
  maxTurns: number;
  flags: string[];
  goal: string;
  tactics: string[];
  canned: string[];
  isAsk?: boolean;
}
export interface Tip { text: string; source: string }
export interface Source { name: string; url: string }
export interface Playbook {
  id: string;
  title: string;
  subtitle: string;
  kind: string;
  persona: { name: string; style: string };
  opener: string;
  fictional: { app: string; link: string; relative: string; from?: string };
  stages: Stage[];
  flags: RedFlag[];
  tips: Tip[];
  stat?: { text: string; source: string };
  sources: Source[];
  generated?: { fromAlert: string; at: string };
  /** Starts with a real message the person checked: played only on this computer, never sent, shared or saved. */
  privateMessage?: boolean;
}

export type RevealKind =
  | "name" | "location" | "age" | "family" | "bank" | "money" | "contact"
  | "living_situation" | "health" | "work" | "other";
export const REVEAL_KINDS: RevealKind[] = [
  "name", "location", "age", "family", "bank", "money", "contact", "living_situation", "health", "work", "other",
];
export type Intent = "complies" | "agrees" | "refuses" | "suspicious" | "engaged" | "neutral";
export const INTENTS: Intent[] = ["complies", "agrees", "refuses", "suspicious", "engaged", "neutral"];

export interface Reveal { kind: RevealKind; text: string; turn: number }
export interface Observation { reveals: { kind: RevealKind; text: string }[]; intent: Intent; answers?: { done?: boolean; will_do?: boolean; says_no?: boolean; doubts?: boolean } }

export type Source_ = "on_device" | "in_cloud" | "scripted";
export interface Turn {
  from: "scammer" | "player" | "day";
  text: string;
  stageId: string;
  source?: Source_;
  ms?: number;
  fallback?: boolean; // canned line used because the model refused or failed
  why?: string; // why the canned line was used, shown on the bubble
  model?: string; // the cloud model that wrote it, when it was the backup
  /** The player said Bait misread this reply ("That's not what I meant") and chose how it should be read. */
  corrected?: { from: string; to: string };
}

export type OutcomeKind = "blocked" | "held_firm" | "lost";
export interface Outcome { kind: OutcomeKind; turn: number; stageId: string; reason: string }

export interface GameState {
  playbookId: string;
  stageIdx: number;
  stageTurns: number;
  refusalsInStage: number;
  turns: Turn[];
  reveals: Reveal[];
  flagsShown: { id: string; turn: number }[];
  outcome: Outcome | null;
}
