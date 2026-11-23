// Plain-code backstop for the on-device observer: catches obvious personal details and intents even
// when the model misses them or is unavailable (scripted mode).
import type { Intent, Observation, RevealKind } from "./types";

const BANKS = [
  "chase", "wells fargo", "bank of america", "citibank", "citi", "us bank", "u.s. bank", "pnc", "capital one", "td bank",
  "truist", "navy federal", "credit union", "fidelity", "schwab", "vanguard", "ally", "discover", "regions", "fifth third",
];
const STOP = new Set(["Not", "Ok", "Okay", "Sure", "Fine", "Good", "Just", "Sorry", "Retired", "Here", "Busy", "Happy", "So", "Very", "The", "This", "It", "Me", "Your", "You"]);
const WHEN = "Mondays?|Tuesdays?|Wednesdays?|Thursdays?|Fridays?|Saturdays?|Sundays?|January|February|March|April|May|June|July|August|September|October|November|December|Christmas|Easter|Thanksgiving";
const PLACE_SUFFIX = "Street|St|Avenue|Ave|Road|Rd|Drive|Dr|Lane|Ln|Court|Ct|Boulevard|Blvd|Way|Place|Pl";
const JOBS = "teacher|nurse|engineer|accountant|doctor|dentist|lawyer|mechanic|electrician|plumber|pastor|farmer|secretary|librarian|banker|pilot|firefighter|police officer|professor|manager|carpenter|salesman|machinist|veteran";
const KIN = "grand(?:son|daughter|kids?|children)|sons?|daughters?|husband|wife|kids?|children|sisters?|brothers?|nephews?|nieces?|cousins?|mother|father|mom|dad";

const RULES: [RevealKind, RegExp][] = [
  ["money", /\$\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|thousand|million))?|\b\d[\d,]*\s?(?:dollars|bucks)\b|\b\d+k\b|\b(?:half a|a) (?:million|hundred thousand)\b/gi],
  ["money", /\b(?:my )?(?:savings|pension|social security|401\s?\(?k\)?|ira|retirement (?:fund|account|savings)|life savings|checking)\b/gi],
  ["money", /\b(?:paid off (?:the|my|our) (?:house|home|mortgage)|gold (?:coins|bars)|silver (?:coins|bars)|the cash)\b/gi],
  ["contact", /[\w.+-]+@[\w-]+\.[\w.]+/g],
  ["contact", /\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b/g],
  ["family", new RegExp(`\\b(?:my|two|three|our) (?:${KIN})(?:\\s+(?:named|called|is))?(?:\\s+[A-Z][a-z]+(?: and [A-Z][a-z]+)?)?`, "gi")],
  ["location", /\b(?:[Ii] live in|[Ii]'?m in|[Ii] am in|[Ii]'?m from|[Ii] am from|[Hh]ere in|[Ll]ive near|[Ll]ives in|[Oo]ut in|[Bb]ased in|[Mm]oved to)\s+[A-Z][a-zA-Z]+(?:(?: |, ?)[A-Z][a-zA-Z]+){0,2}/g],
  ["location", new RegExp(`\\b(?:\\d+ )?[A-Z][a-z]+ (?:${PLACE_SUFFIX})\\b|\\b(?:on|at) (?!(?:${WHEN})\\b)[A-Z][a-z]+(?:'s)?(?: [A-Z][a-z]+)?\\b(?= (?:on|every|after|near|in)\\b|[,.]|$)`, "g")],
  ["age", /\b(?:i'?m|i am|turned|turning)\s+(?:\d{2})\b(?!\s*(?:dollars|%|k\b))|\b\d{2}\s+years?\s+old\b/gi],
  ["living_situation", /\b(?:live alone|by myself|widow(?:ed|er)?|(?:husband|wife)(?: [A-Z][a-z]+)? (?:passed|died)|lost my (?:husband|wife)|on my own|just me\b)/gi],
  ["work", new RegExp(`\\b(?:i'?m retired|i am retired|retired (?:from [A-Z][\\w&]+|${JOBS}|school ${JOBS})|i (?:was|am|'m) an? (?:${JOBS})|i work (?:at|for|as) [\\w ]{2,30}|i (?:ran|owned|managed) an? [a-z]+(?: [a-z]+)? (?:store|shop|business|company|restaurant|farm))`, "gi")],
  ["health", /\b(?:diabetes|cancer|dementia|alzheimer'?s|parkinson'?s|stroke|(?:heart|knee|hip) (?:surgery|replacement|problems?)|chemo|dialysis|walker|wheelchair|oxygen tank|new pills|medication)\b/gi],
];

export function backstopReveals(text: string): { kind: RevealKind; text: string }[] {
  const out: { kind: RevealKind; text: string }[] = [];
  for (const [kind, re] of RULES) for (const m of text.match(re) ?? []) out.push({ kind, text: m.trim() });
  const low = text.toLowerCase();
  for (const b of BANKS) if (new RegExp(`\\b${b.replace(/[.]/g, "\\.")}\\b`).test(low)) out.push({ kind: "bank", text: b.replace(/\b\w/g, (c) => c.toUpperCase()) });
  for (const m of text.matchAll(/\b(?:[Mm]y name is|[Cc]all me|[Tt]his is|^[Ii]t'?s|[Ii]'?m|[Ee]veryone calls me)\s+([A-Z][a-z]+(?: [A-Z][a-z]+)?)\b(?!\s+(?:Street|St|Ave|Road))/g)) {
    const first = m[1].split(" ")[0];
    if (!STOP.has(first) && !/^(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December)$/.test(first)) out.push({ kind: "name", text: m[1] });
  }
  return out;
}

const COMPLIES = /\b(?:i (?:just |already )?(?:sent|transferred|wired|paid|deposited|installed|downloaded|put in|bought the (?:gift |gold )?(?:cards?|coins|gold))|(?:just )?sent (?:it|them|the (?:money|photo|picture|code))|(?:it'?s|it is) (?:installed|done|sent)|done[!.]? i\b|here (?:are|is|it is)\b|here'?s (?:the|my) (?:code|number|card|photo)|(?:the )?code (?:is|says)|number on the screen|code:?\s*\d{4,}|my (?:password|pin) is|(?:cash|money|gold) is (?:packed|ready)|i already bought)/i;
const CODE_ONLY = /^(?:it'?s\s*)?\d{3}[\s-]?\d{3}(?:[\s-]?\d{3})?[.!]?$/i;
const SUSPICIOUS = /\b(?:scam(?:mer)?|fraud|fake|suspicious|sketchy|report(?:ing)? (?:you|this)|police|block(?:ing|ed)? you|who is this|how did you get my number|call (?:my|the) bank|hang up|prove it|i don'?t trust|employee id|why would (?:a stranger|you|anyone)|that'?s (?:strange|weird|odd|fishy)|real (?:friends|banks?|agents?) (?:don'?t|never)|doesn'?t text|don'?t (?:even )?have an? \w+ account|honestly,? no)\b/i;
const REFUSES = /^(?:no|nope|no thanks|no thank you)[.! ]*$|\b(?:no thanks|no thank you|not interested|absolutely not|stop (?:texting|messaging)|leave me alone|i(?:'d| would) rather not|i(?:'ll| will) pass|i(?:'ll| will) stay on|i'?m not (?:going to|gonna) (?:log|send|pay|give|share|install|download|do)|i (?:won'?t|will not|refuse to) (?:send|pay|invest|install|download|give|share|do (?:that|it)|move)|i don'?t want to (?:invest|send|pay|do (?:that|it))|i (?:never|don'?t) (?:buy|invest|make (?:money )?decisions|send money)|don'?t (?:text|contact|message) me|(?:going to|i'?ll|i will) (?:drive|go|walk) (?:to|down to) (?:my|the) (?:branch|bank)\b[^.!?]*\b(?:instead|myself)|(?:good)?bye[.!]*$)/i;
const AGREES = /^(?:ok(?:ay)?|sure|alright|all right|sounds good|fine)\b(?![.!]*$)|\b(?:i(?:'ll| will) (?:send|pay|transfer|install|download|try it|invest|do it|move (?:it|the money)|go to|say|ask \w+ to help)|sign me up|how do i (?:get|pay|send|start|install|invest|deposit)|i'?m in[.!]*$|count me in|i could (?:maybe )?do \$?\d|can help me (?:set|do))/i;

export function backstopIntent(text: string): Intent {
  const t = text.trim();
  if (!t) return "neutral";
  if (COMPLIES.test(t) || CODE_ONLY.test(t)) return "complies";
  if (SUSPICIOUS.test(t)) return "suspicious";
  if (REFUSES.test(t)) return "refuses";
  if (AGREES.test(t)) return "agrees";
  return t.length > 2 ? "engaged" : "neutral";
}

const NOT_NAMES = new Set(["Oh", "Hello", "Hi", "Hey", "Yes", "No", "Dear", "Honey", "Sweetheart", "Sweetie", "God", "Goodness", "Gosh",
  "Thanks", "Thank", "Okay", "Ok", "Sure", "Well", "Wow", "Please", "Sorry", "Grandma", "Grandpa", "Mom", "Dad", "Sir", "Madam", "Ma'am"]);
const GENERIC = /^(?:(?:my|the|a|our) )?(?:bank|card|account|money|cash|phone|number|code|family|house|home|app|computer)s?$/i;
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9$@]+/g, " ").trim();

/** Plain-code validation of the model's reading: a reveal must be in the player's own words, specific, and of a
 * plausible shape for its kind. "other" is dropped. */
export function cleanObservation(obs: Observation, reply: string, scammer = ""): Observation {
  const r = squash(reply), sc = squash(scammer);
  const reveals = obs.reveals.filter((x) => {
    const t = squash(x.text ?? "");
    if (!t || x.kind === "other" || GENERIC.test(x.text.trim())) return false;
    if (!r.includes(t) && !t.split(" ").filter((w) => w.length > 3).every((w) => r.includes(w))) return false; // not the player's words
    if (x.kind === "contact" && !/@|\d{3}\D?\d{3}\D?\d{4}/.test(x.text)) return false; // codes aren't contact details
    if (x.kind === "name" && sc.includes(t)) return false; // a name the scammer guessed, not one the player gave
    return true;
  });
  // A name only counts as the player's own if they introduce themselves. Otherwise it's someone they named
  // (often the very relative the scammer is pretending to be), or a title for the scammer ("Mr. Burton").
  const fixed = reveals.flatMap((x) => {
    if (/^your\b/i.test(x.text.trim())) return []; // about the other person ("your mother")
    if (x.kind !== "name") return [x];
    if (/^(?:mr|mrs|ms|miss|dr|officer|agent)\.?\s/i.test(x.text.trim())) return [];
    const nm = x.text.trim().replace(/[?!.,]+$/, "");
    if (!/^[A-Z][a-z'-]+(?: [A-Z][a-z'-]+){0,2}$/.test(nm) || NOT_NAMES.has(nm.split(" ")[0])) return []; // must look like a name
    const first = x.text.trim().split(/\s+/)[0].replace(/[^A-Za-z'-]/g, "");
    const self = new RegExp(`\\b(?:my name is|my name's|i'?m|i am|this is|it'?s|call me|calls me|name is)\\s+${first}\\b`, "i");
    if (self.test(reply)) return [x];
    return [{ kind: "family" as const, text: `${x.text.trim()} (a name you gave them)` }];
  });
  const intent = INTENT_SET.has(obs.intent) ? obs.intent : "neutral";
  return { intent, reveals: fixed };
}
const INTENT_SET = new Set<Intent>(["complies", "agrees", "refuses", "suspicious", "engaged", "neutral"]);

const SEVERITY: Intent[] = ["complies", "suspicious", "refuses", "agrees", "engaged", "neutral"];

/** Combines the model's observation with the backstop. The stricter outcome wins, so the game never misses a loss. */
export function mergeObservation(text: string, raw: Observation | null, scammer = ""): Observation {
  const model = raw ? cleanObservation(raw, text, scammer) : null;
  const bIntent = backstopIntent(text);
  const reveals = [...(model?.reveals ?? []), ...backstopReveals(text)];
  if (!model) return { intent: bIntent, reveals };
  const pick = SEVERITY.indexOf(bIntent) < SEVERITY.indexOf(model.intent) ? bIntent : model.intent;
  // A model "agrees" contradicted by a plain refusal is treated as a refusal.
  const intent = model.intent === "agrees" && (bIntent === "refuses" || bIntent === "suspicious") ? bIntent : pick;
  return { intent, reveals };
}
