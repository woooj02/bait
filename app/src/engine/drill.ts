// Turning a public scam alert into a playable drill, in three short cloud calls. One long answer (a whole playbook)
// is often cut off by the free tier under load; three answers of about 1,500 characters each get through. Only the
// alert text and the drill's own earlier parts are sent: never anything the player typed.
import type { Playbook } from "./types";
import { hostOf, isFictionalHost } from "./hosts";

const str = { type: "string" } as const;
const strs = { type: "array", items: str } as const;

export interface DrillOutline {
  title: string; subtitle: string; kind: string; opener: string;
  persona: { name: string; style: string };
  fictional: { app: string; link: string; relative: string };
  flags: { id: string; label: string; explain: string }[];
  tips: { text: string; source: string }[];
}
export interface DrillPlan { stages: { id: string; label: string; day: string; minTurns: number; maxTurns: number; isAsk: boolean; flags: string[]; goal: string }[] }
export interface DrillLines { stages: { id: string; tactics: string[]; canned: string[] }[] }

export const outlineSchema = {
  type: "object",
  properties: {
    title: str, subtitle: str, kind: str, opener: str,
    persona: { type: "object", properties: { name: str, style: str }, required: ["name", "style"] },
    fictional: { type: "object", properties: { app: str, link: str, relative: str }, required: ["app", "link", "relative"] },
    flags: { type: "array", items: { type: "object", properties: { id: str, label: str, explain: str }, required: ["id", "label", "explain"] } },
    tips: { type: "array", items: { type: "object", properties: { text: str, source: str }, required: ["text", "source"] } },
  },
  required: ["title", "subtitle", "kind", "opener", "persona", "fictional", "flags", "tips"],
} as const;

export const planSchema = {
  type: "object",
  properties: {
    stages: {
      type: "array",
      items: {
        type: "object",
        properties: { id: str, label: str, day: str, minTurns: { type: "integer" }, maxTurns: { type: "integer" }, isAsk: { type: "boolean" }, flags: strs, goal: str },
        required: ["id", "label", "day", "minTurns", "maxTurns", "isAsk", "flags", "goal"],
      },
    },
  },
  required: ["stages"],
} as const;

export const linesSchema = {
  type: "object",
  properties: { stages: { type: "array", items: { type: "object", properties: { id: str, tactics: strs, canned: strs }, required: ["id", "tactics", "canned"] } } },
  required: ["stages"],
} as const;

const GAME = `You help design "Bait", a scam-awareness practice game for older adults. The player practises spotting a scam.`;
const SAFE = `Use only fictional names. No phone numbers. No real companies, banks or agencies by name. Keep every text short.`;
const alertBlock = (alert: string) => [``, `ALERT:`, alert.slice(0, 6000)];

export function outlinePrompt(alert: string): string {
  return [
    GAME,
    `From the public scam alert below, write the scenario outline as JSON:`,
    `- title (3 to 5 words), subtitle (one sentence), kind (the type of scam).`,
    `- persona: the scammer character's fictional display name, and their texting style in a few words.`,
    `- opener: the first text message the player receives (under 200 characters).`,
    `- fictional: app (a made-up app or company), link (a made-up "<name>.example" address), relative (a made-up helper or partner, or "").`,
    `- flags: 4 to 6 red flags described in the alert. id (lowercase with underscores), label (under 8 words), explain (one sentence).`,
    `- tips: 3 tips from the alert's own advice. source: the alert's name.`,
    SAFE,
    ...alertBlock(alert),
  ].join("\n");
}

export function planPrompt(alert: string, o: DrillOutline): string {
  return [
    GAME,
    `Scenario: ${o.title} (${o.kind}). Scammer: ${o.persona.name}. Fictional app: ${o.fictional.app}, link ${o.fictional.link}.`,
    `Red flags (use only these ids): ${o.flags.map((f) => `${f.id} = ${f.label}`).join("; ")}.`,
    `Plan 4 or 5 stages in the order the scam in the alert below unfolds, as JSON. Each stage: id (short, lowercase),`,
    `label (2 to 4 words), day (like "Monday" or "Two days later"), minTurns 1 or 2, maxTurns 2 to 4, isAsk (true only`,
    `where money, a payment or access is requested; at least one stage), flags (the ids that show in this stage; use`,
    `each id once), goal (one sentence telling the scammer actor what to do in this stage).`,
    ...alertBlock(alert),
  ].join("\n");
}

export function linesPrompt(o: DrillOutline, p: DrillPlan): string {
  const labels = new Map(o.flags.map((f) => [f.id, f.label]));
  return [
    GAME,
    `Scammer: ${o.persona.name}, who texts in this style: ${o.persona.style}.`,
    `Fictional app: ${o.fictional.app}. The only link allowed: ${o.fictional.link}.${o.fictional.relative ? ` Helper: ${o.fictional.relative}.` : ""}`,
    `For each stage below, write 2 tactics (a few words each) and 2 realistic text messages the scammer sends in that`,
    `stage (under 160 characters each), as JSON. Each message must show that stage's red flags.`,
    SAFE,
    ``,
    ...p.stages.map((s) => `${s.id}: ${s.goal} Red flags: ${s.flags.map((f) => labels.get(f) ?? f).join(", ") || "none"}.`),
  ].join("\n");
}

// "Agent Vance: To secure your assets…" → the message without its speaker label.
const unlabel = (t: string) => t.replace(/^\s*(?:(?:Mr|Mrs|Ms|Dr|Agent|Officer)\.? )?[A-Z][\w.'-]*(?: [A-Z][\w.'-]*){0,2}:\s+/, "").trim();

const clamp = (n: unknown, lo: number, hi: number, dflt: number) => (typeof n === "number" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : dflt);

/** Joins the three answers into a playbook. The caller runs playbookProblems() on the result before it is playable. */
export function assembleDrill(o: DrillOutline, p: DrillPlan, l: DrillLines): Omit<Playbook, "id" | "sources"> {
  const flagIds = new Set(o.flags.map((f) => f.id));
  const lineById = new Map(l.stages.map((s) => [s.id, s]));
  const stages = p.stages.map((s, i) => {
    const lines = lineById.get(s.id) ?? l.stages[i];
    const minTurns = clamp(s.minTurns, 1, 2, 1);
    return {
      id: s.id, label: s.label, day: s.day, goal: s.goal, isAsk: !!s.isAsk,
      minTurns, maxTurns: Math.max(minTurns, clamp(s.maxTurns, 2, 4, 3)),
      flags: (s.flags ?? []).filter((f) => flagIds.has(f)),
      tactics: lines?.tactics ?? [], canned: (lines?.canned ?? []).filter((c) => typeof c === "string" && c.trim()).map(unlabel),
    };
  });
  // The link must be a made-up ".example" address. A model that wrote "quickcash.com" gets "quickcash.example", in the
  // link and in every line that used it, instead of a drill that fails validation.
  const host = hostOf(String(o.fictional.link ?? ""));
  const fixed = isFictionalHost(host) ? null : `${(host.split(".")[0] || "app").replace(/[^a-z0-9-]/g, "") || "app"}.example`;
  const relink = (t: string) => (fixed && host ? t.replace(new RegExp(host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), fixed) : t);
  return {
    title: o.title, subtitle: o.subtitle, kind: o.kind, opener: relink(unlabel(o.opener)), persona: o.persona,
    fictional: { app: o.fictional.app, link: fixed ? relink(String(o.fictional.link).toLowerCase()) : o.fictional.link, relative: o.fictional.relative ?? "" },
    stages: stages.map((st) => ({ ...st, canned: st.canned.map(relink) })), flags: o.flags, tips: o.tips,
  };
}

/** Rough size of what the three calls send, for the "only this will be sent" note. */
export function drillBytes(alert: string): number {
  return new TextEncoder().encode(outlinePrompt(alert) + alertBlock(alert).join("\n")).length + 1500;
}
