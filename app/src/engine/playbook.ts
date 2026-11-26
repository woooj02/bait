import type { Playbook } from "./types";
import { hostOf, hostsIn, isFictionalHost } from "./hosts";

// Every field is checked for type and size, because a playbook can come from a share link, this browser's storage or
// the cloud. An independent audit (2026-11-25) decoded a shared drill with a number for a tip and an object for a
// flag's explanation; the debrief then threw. Sizes are generous next to the bundled scenarios (longest line 167).
const isStr = (v: unknown, max: number, min = 1): v is string => typeof v === "string" && v.trim().length >= min && v.length <= max;
const isInt = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;
const isArr = (v: unknown, lo: number, hi: number): v is unknown[] => Array.isArray(v) && v.length >= lo && v.length <= hi;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Validates a playbook (bundled, shared, saved or cloud-generated). Returns a list of problems; empty means valid. */
export function playbookProblems(p: unknown): string[] {
  const errs: string[] = [];
  if (!isObj(p)) return ["not an object"];
  const o = p as Record<string, any>;
  const sizes: [string, number][] = [["id", 80], ["title", 120], ["subtitle", 300], ["kind", 80], ["opener", 400]];
  for (const [k, max] of sizes) if (!isStr(o[k], max)) errs.push(`missing or too long: ${k}`);
  const person = (v: unknown) => isObj(v) && isStr(v.name, 80) && isStr(v.style, 300);
  if (!person(o.persona)) errs.push("missing persona");
  const f = o.fictional;
  if (!isObj(f) || !isStr(f.app, 80) || !isStr(f.link, 120) || (f.relative !== undefined && !isStr(f.relative, 120, 0)) || (f.from !== undefined && !isStr(f.from, 80, 0))) {
    errs.push("missing fictional details");
  } else if (!isFictionalHost(hostOf(f.link))) errs.push(`fictional link must be a made-up .example address: ${f.link}`);

  if (!isArr(o.flags, 2, 16)) errs.push("need 2 to 16 red flags");
  const flags = Array.isArray(o.flags) ? o.flags : [];
  const flagIds = new Set<string>();
  for (const fl of flags) {
    if (!isObj(fl) || !isStr(fl.id, 60) || !isStr(fl.label, 160) || !isStr(fl.explain, 500) || (fl.cue !== undefined && !isStr(fl.cue, 300))) {
      errs.push("flag missing id/label/explain"); continue;
    }
    if (flagIds.has(fl.id)) errs.push(`duplicate flag ${fl.id}`);
    flagIds.add(fl.id);
  }

  if (!isArr(o.stages, 3, 8)) errs.push("need 3 to 8 stages");
  const stages = Array.isArray(o.stages) ? o.stages : [];
  const stageIds = new Set<string>();
  const strings = (v: unknown, lo: number, hi: number, max: number) => isArr(v, lo, hi) && v.every((x) => isStr(x, max));
  for (const s of stages) {
    if (!isObj(s)) { errs.push("stage is not an object"); continue; }
    const id = isStr(s.id, 60) ? s.id : "?";
    if (id === "?" || stageIds.has(id)) errs.push(`bad or duplicate stage id ${String(s.id)}`);
    stageIds.add(id);
    if (!isStr(s.goal, 500)) errs.push(`stage ${id}: missing goal`);
    if (!isStr(s.day, 60)) errs.push(`stage ${id}: missing day`);
    if (s.label !== undefined && !isStr(s.label, 80)) errs.push(`stage ${id}: bad label`);
    if (s.persona !== undefined && !person(s.persona)) errs.push(`stage ${id}: bad persona`);
    if (s.isAsk !== undefined && typeof s.isAsk !== "boolean") errs.push(`stage ${id}: bad isAsk`);
    if (!strings(s.canned, 1, 12, 400)) errs.push(`stage ${id}: needs 1 to 12 scripted lines of text`);
    if (!strings(s.tactics, 0, 12, 300)) errs.push(`stage ${id}: bad tactics`);
    if (!isInt(s.minTurns, 1, 6) || !isInt(s.maxTurns, 1, 6) || (s.maxTurns as number) < (s.minTurns as number)) errs.push(`stage ${id}: bad turn counts`);
    if (!strings(s.flags, 0, 16, 60)) errs.push(`stage ${id}: bad flags`);
    else for (const fl of s.flags as string[]) if (!flagIds.has(fl)) errs.push(`stage ${id}: unknown flag ${fl}`);
  }
  // A cue must be a valid pattern, and the scripted lines of the first stage that raises the flag must say it, so a
  // scripted fallback always carries the stage's key moment.
  const firstStage = new Map<string, any>();
  for (const s of stages) if (isObj(s) && Array.isArray(s.flags)) for (const fl of s.flags) if (!firstStage.has(fl)) firstStage.set(fl, s);
  for (const fl of flags) {
    if (!isObj(fl) || typeof fl.cue !== "string") continue;
    let re: RegExp;
    try { re = new RegExp(fl.cue, "i"); } catch { errs.push(`flag ${String(fl.id)}: bad cue`); continue; }
    const s = firstStage.get(fl.id as string);
    const lines = s && Array.isArray(s.canned) ? [...s.canned, ...(s === stages[0] ? [o.opener] : [])] : [];
    if (s && !lines.some((l: unknown) => typeof l === "string" && re.test(l))) errs.push(`stage ${s.id}: no scripted line says flag ${String(fl.id)}`);
  }
  if (!stages.some((s: any) => isObj(s) && s.isAsk === true)) errs.push("no stage asks for money or access");

  if (!isArr(o.tips, 1, 10) || !o.tips.every((t: unknown) => isObj(t) && isStr(t.text, 400) && isStr(t.source, 160))) errs.push("need 1 to 10 tips, each with text and a source");
  if (o.stat !== undefined && !(isObj(o.stat) && isStr(o.stat.text, 400) && isStr(o.stat.source, 160))) errs.push("bad stat");
  if (o.sources !== undefined && !(isArr(o.sources, 0, 10) && o.sources.every((x: unknown) => isObj(x) && isStr(x.name, 200) && isStr(x.url, 300) && /^(?:https:\/\/[^\s"<>]+|#)$/.test(x.url)))) errs.push("bad sources");
  if (o.generated !== undefined && !(isObj(o.generated) && isStr(o.generated.fromAlert, 20000) && isStr(o.generated.at, 40))) errs.push("bad generated note");
  if (o.privateMessage !== undefined && typeof o.privateMessage !== "boolean") errs.push("bad privateMessage");

  // Safety: no address but the scenario's own made-up one, and no phone number outside 555-01xx, in anything the
  // scammer can say.
  if (!errs.length) {
    const said = [o.opener, ...stages.flatMap((s: any) => s.canned)].join(" ");
    const allowed = hostOf(f.link);
    for (const host of hostsIn(said)) if (host !== allowed) errs.push(`real-looking link: ${host}`);
    for (const m of said.match(/\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b/g) ?? []) if (!/\b\d{3}[-.\s]555[-.\s]01\d\d\b/.test(m)) errs.push(`real-looking phone: ${m}`);
  }
  return errs;
}

export function asPlaybook(p: unknown): Playbook {
  const errs = playbookProblems(p);
  if (errs.length) throw new Error("Invalid playbook: " + errs.join("; "));
  return p as Playbook;
}
