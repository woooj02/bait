import type { Playbook } from "./types";

/** Validates a playbook (bundled or cloud-generated). Returns a list of problems; empty means valid. */
export function playbookProblems(p: unknown): string[] {
  const errs: string[] = [];
  const o = p as Record<string, any>;
  if (!o || typeof o !== "object") return ["not an object"];
  for (const k of ["id", "title", "subtitle", "kind", "opener"]) if (typeof o[k] !== "string" || !o[k].trim()) errs.push(`missing ${k}`);
  if (!o.persona?.name || !o.persona?.style) errs.push("missing persona");
  if (!o.fictional || typeof o.fictional.app !== "string" || typeof o.fictional.link !== "string") errs.push("missing fictional details");
  if (!Array.isArray(o.flags) || o.flags.length < 2) errs.push("need at least 2 red flags");
  const flagIds = new Set((o.flags ?? []).map((f: any) => f?.id));
  for (const f of o.flags ?? []) if (!f?.id || !f?.label || !f?.explain) errs.push("flag missing id/label/explain");
  if (!Array.isArray(o.stages) || o.stages.length < 3 || o.stages.length > 8) errs.push("need 3 to 8 stages");
  const stageIds = new Set<string>();
  for (const s of o.stages ?? []) {
    if (!s?.id || stageIds.has(s.id)) errs.push(`bad or duplicate stage id ${s?.id}`);
    stageIds.add(s?.id);
    if (typeof s?.goal !== "string" || !s.goal) errs.push(`stage ${s?.id}: missing goal`);
    if (!Array.isArray(s?.canned) || s.canned.length < 1) errs.push(`stage ${s?.id}: needs a canned line`);
    if (!(s?.minTurns >= 1) || !(s?.maxTurns >= s?.minTurns) || s?.maxTurns > 6) errs.push(`stage ${s?.id}: bad turn counts`);
    for (const f of s?.flags ?? []) if (!flagIds.has(f)) errs.push(`stage ${s?.id}: unknown flag ${f}`);
  }
  // A cue must be a valid pattern, and the scripted lines of the first stage that raises the flag must say it, so a
  // scripted fallback always carries the stage's key moment.
  const firstStage = new Map<string, any>();
  for (const s of o.stages ?? []) for (const f of s?.flags ?? []) if (!firstStage.has(f)) firstStage.set(f, s);
  for (const f of o.flags ?? []) {
    if (f?.cue === undefined) continue;
    let re: RegExp;
    try { re = new RegExp(f.cue, "i"); } catch { errs.push(`flag ${f.id}: bad cue`); continue; }
    const s = firstStage.get(f.id);
    const lines = s ? [...(s.canned ?? []), ...(s === o.stages[0] ? [o.opener] : [])] : [];
    if (s && !lines.some((l: string) => re.test(l))) errs.push(`stage ${s.id}: no scripted line says flag ${f.id}`);
  }
  if (!(o.stages ?? []).some((s: any) => s?.isAsk)) errs.push("no stage asks for money or access");
  if (!Array.isArray(o.tips) || o.tips.length < 1) errs.push("need at least 1 tip");
  // Safety: no real-looking links or phone numbers in anything the scammer can say.
  const said = [o.opener, ...(o.stages ?? []).flatMap((s: any) => s?.canned ?? [])].join(" ");
  for (const m of said.match(/\b[\w-]+\.(com|net|org|io|co|app|xyz|info|biz|us)\b/gi) ?? []) errs.push(`real-looking link: ${m}`);
  for (const m of said.match(/\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b/g) ?? []) if (!/\b\d{3}[-.\s]555[-.\s]01\d\d\b/.test(m)) errs.push(`real-looking phone: ${m}`);
  return errs;
}

export function asPlaybook(p: unknown): Playbook {
  const errs = playbookProblems(p);
  if (errs.length) throw new Error("Invalid playbook: " + errs.join("; "));
  return p as Playbook;
}
