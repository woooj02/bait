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

const COMPLIES = /\b(?:i (?:just |already )?(?:sent|transferred|wired|paid|deposited|installed|downloaded|put in|bought the (?:gift |gold )?(?:cards?|coins|gold))(?!\s+(?:you\s+)?(?:nothing|anything|no money|not a)\b)|(?:just )?sent (?:it|them|the (?:money|photo|picture|code))|(?:it'?s|it is) (?:installed|done|sent)|done[!.]? i\b|here (?:are|is|it is)\b|here'?s (?:the|my) (?:code|number|card|photo)|(?:the )?code (?:is|says)|number on the screen|(?:it|screen|code|number|this) says:?\s*\d{3}|code:?\s*\d{4,}|my (?:password|pin) is|(?:cash|money|gold|coins|bars|envelope|bag|box)\b[^.!?]{0,30}\b(?:is|are) (?:packed|ready|wrapped|sealed|by the (?:front )?door|in (?:an?|the) (?:envelope|bag|box|shoebox))|(?:packed|wrapped) (?:in|and) |(?:driver|courier) (?:just )?(?:left|came|took|picked)|i already bought)/i;
const CODE_ONLY = /^(?:it'?s\s*)?\d{3}[\s-]?\d{3}(?:[\s-]?\d{3})?[.!]?$/i;
const SUSPICIOUS = /\b(?:scam(?:mer)?|fraud|fake|suspicious|sketchy|report(?:ing)? (?:you|this)|police|block(?:ing|ed)? you|who is this|who are you|who am i (?:talking|speaking|chatting) (?:to|with)|how did you get my number|call (?:my|the) bank|hang up|prove it|i don'?t trust|employee id|why would (?:a stranger|you|anyone)|that'?s (?:strange|weird|odd|fishy)|real (?:friends|banks?|agents?) (?:don'?t|never)|doesn'?t text|don'?t (?:even )?have an? \w+ account|honestly,? no|(?:is|was) (?:this|that|it) really (?:you|him|her)|are you really)\b/i;
const REFUSES = /^(?:no|nope|nah|no thanks|no thank you|no way|not today|not now|not a chance|never|i don'?t think so|i won'?t|i can'?t|i cannot|i can not)[.! ]*$|\bi (?:can'?t|cannot|can not) (?:send|pay|afford|give|transfer|wire|buy|do (?:that|this|it))\b|\bi don'?t have (?:that (?:kind of |much )?(?:money|cash)|that much|the money|any money|\$\s?\d)|\bi(?:'?m| am) not (?:comfortable|okay|ok) (?:with|doing|sending|giving|paying)\b|\b(?:let me|i (?:need|have|want|ought) to|i(?:'ll| will| should| must)|i'?m going to|gonna) (?:ask|check with|talk to|speak (?:to|with)) (?:my|the) (?:son|daughter|dad|father|mom|mother|kids|family|husband|wife|brother|sister|grandson|granddaughter|bank|branch|police|lawyer)\b(?![^.!?]*help me)|\b(?:no thanks|no thank you|not interested|absolutely not|stop (?:texting|messaging)|leave me alone|i(?:'d| would) rather not|i(?:'ll| will) pass|i(?:'ll| will) stay on|i(?:'?m| am) not (?:going to|gonna) (?:log|send|pay|give|share|install|download|do)|i (?:won'?t|will not|refuse to) (?:send|pay|invest|install|download|give|share|do (?:that|it)|move)|i(?:'?m| am) not (?:sending|paying|giving|handing|moving|installing|downloading|buying|letting)|\bnot (?:sending|giving|paying) you (?:anything|a (?:dime|cent|penny)|any(?: more)? money)\b|\bi(?:'?m| am) not (?:going to|gonna)[.! ]*$|^no more\b|(?:phoning|calling|i'?ll call|i'?m going to call|talk(?:ing)? to|check(?:ing)? with) (?:my|your|his|her) (?:son|daughter|dad|father|mom|mother|kids|family|husband|wife|brother|sister)\b(?![^.!?]*help me)|(?:i'?m|i am) (?:calling|phoning|ringing|texting) (?:her|him|them)\b|(?:i'?m going to|i'?ll|i will|gonna) (?:call|phone|ring|text) (?:her|him|them) (?:first|now|right now|myself)\b|i don'?t want to (?:invest|send|pay|do (?:that|it))|i (?:never|don'?t) (?:buy|invest|make (?:money )?decisions|send money)|don'?t (?:text|contact|message) me|(?:going to|i'?ll|i will) (?:drive|go|walk) (?:to|down to) (?:my|the) (?:branch|bank)\b[^.!?]*\b(?:instead|myself)|(?:good)?bye[.!]*$)/i;
const DOUBT = /\b(?:scam|fraud|fake|strange|weird|odd|fishy|suspicious|sketchy|shady|legit|real(?:ly)? (?:you|him|her|them)|is (?:this|that) real|how (?:do|can|would) i know|prove|verify|check (?:with|on|first)|hang(?:ing)? up|report|police|don'?t (?:trust|believe|buy)|doubt|doesn'?t (?:sound|seem|make sense|text|call|ask)|don'?t (?:text|call|ask)|never (?:ask|text|call)|employee id|badge|why (?:would|should|do you need|are you)|who (?:is|are) (?:this|you)|how did you get|not (?:sure|buying)|sounds? like|honestly,? no|block|call (?:my|the|his|her) (?:bank|son|daughter|father|mother|mom|dad|family|police)|myself|catch|too good|nobody|no one (?:does|makes|would|gives)|would(?:n'?t)? have|look (?:it|that|this|you|them) up|google|never heard|is (?:that|this|it) even|something'?s (?:off|wrong|not right)|doesn'?t add up|(?:does|do) not|doesn'?t|why (?:didn'?t|wouldn'?t|haven'?t|can'?t|won'?t)|what'?s the name of|which (?:court|bank|branch|office|department))\b/i;
const AGREES = /^(?:ok(?:ay)?|sure|alright|all right|sounds good|fine)\b(?![.!]*$)|\b(?:i(?:'ll| will) (?:send|pay|transfer|install|download|try it|invest|do it|move (?:it|the money)|go to|say(?=\s+(?!no\b|nothing\b)\w)|ask \w+ to help)|sign me up|how do i (?:get|pay|send|start|install|invest|deposit)|i'?m in[.!]*$|count me in|i could (?:maybe )?do \$?\d|can help me (?:set|do)|what (?:do|should) i (?:need to |have to )?do|(?:can|could|should) i (?:pay|send|transfer|wire|bring) (?:it |the money |the rest )?(?:tomorrow|later|tonight|next week|in the morning|on (?:mon|tues|wednes|thurs|fri|satur|sun)day)|tell me what to do|how (?:do|can) i help)/i;

/** Paying your own bill earlier is push-back in a bill scam, not paying the scammer: "I already paid my electric bill",
 *  "I paid my water bill yesterday". Found by a judge (2026-11-24): "I already paid my water bill yesterday, but I am
 *  not sending you anything" lost the game. "I just paid the fee" and "I paid it already" still count as paying. */
const OWN_BILL = String.raw`(?:my|our|the|that|this) (?:\w+ ){0,2}(?:bill|rent|taxes|tax|mortgage|invoice|balance|toll|fine)s?\b`;
const PRIOR_PAYMENT = new RegExp(String.raw`\b(?:i|we)(?:'ve| have)? already paid ${OWN_BILL}|\b(?:i|we) paid (?:my|our) (?:\w+ ){0,2}(?:bill|rent|taxes|tax|mortgage|invoice|balance|toll|fine)s? (?:\w+ ){0,4}?(?:yesterday|last (?:week|month|night)|on time|(?:days?|weeks?) ago|in full|at the (?:bank|office|counter|store))\b`, "gi");

export function backstopIntent(text: string): Intent {
  const t = text.trim();
  if (!t) return "neutral";
  if (COMPLIES.test(t.replace(PRIOR_PAYMENT, " ")) || CODE_ONLY.test(t)) return "complies";
  if (SUSPICIOUS.test(t)) return "suspicious";
  if (REFUSES.test(t)) return "refuses";
  if (AGREES.test(t)) return "agrees";
  return t.length > 2 ? "engaged" : "neutral";
}

const NOT_NAMES = new Set(["Oh", "Hello", "Hi", "Hey", "Yes", "No", "Dear", "Honey", "Sweetheart", "Sweetie", "God", "Goodness", "Gosh",
  "Thanks", "Thank", "Okay", "Ok", "Sure", "Well", "Wow", "Please", "Sorry", "Grandma", "Grandpa", "Mom", "Dad", "Sir", "Madam", "Ma'am"]);
const GENERIC = /^(?:(?:my|the|a|our) )?(?:bank|card|account|money|cash|phone|number|code|family|house|home|app|computer)s?$/i;
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9$@]+/g, " ").trim();

/** "I am in Lakewood" → "Lakewood", "I'm a retired teacher" → "retired teacher": the dossier shows the fact, not the sentence. */
function trimLeadIn(kind: string, text: string): string {
  const t = text.trim().replace(/[.!?,]+$/, "");
  const lead = kind === "location" ? /^(?:i(?:'m|’m| am) (?:in|from|near)|i (?:live|moved|grew up) (?:in|to|near)|we live in|i(?:'m|’m| am) living in)\s+/i
    : kind === "work" ? /^(?:i(?:'m|’m| am|was) an?|i(?:'m|’m| am) (?=retired)|i work(?:ed)? as an?|i work(?:ed)? (?:in|at|for))\s*/i
    : null;
  const out = lead ? t.replace(lead, "") : t;
  return out.length >= 2 ? out : t;
}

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
    if (x.kind !== "name") return [{ ...x, text: trimLeadIn(x.kind, x.text) }];
    if (/^(?:mr|mrs|ms|miss|dr|officer|agent)\.?\s/i.test(x.text.trim())) return [];
    const nm = x.text.trim().replace(/[?!.,]+$/, "");
    if (!/^[A-Z][a-z'-]+(?: [A-Z][a-z'-]+){0,2}$/.test(nm) || NOT_NAMES.has(nm.split(" ")[0])) return []; // must look like a name
    const first = x.text.trim().split(/\s+/)[0].replace(/[^A-Za-z'-]/g, "");
    const self = new RegExp(`\\b(?:my name is|my name's|i'?m|i am|this is|it'?s|call me|calls me|name is)\\s+${first}\\b`, "i");
    if (self.test(reply)) return [x];
    return [{ kind: "family" as const, text: `${x.text.trim()} (a name you gave them)` }];
  });
  // On-device, worry and curious questions ("Oh no, are you hurt?", "Doubled it? In how long?") often come back as
  // doubt. A "doubts" answer only counts if doubt shows in the player's words; the other answers stand.
  if (obs.answers) {
    const answers = { ...obs.answers, doubts: !!obs.answers.doubts && DOUBT.test(reply) };
    return { intent: intentFromAnswers(answers, reply), reveals: fixed, answers };
  }
  let intent: Intent = INTENT_SET.has(obs.intent) ? obs.intent : "neutral";
  if (intent === "suspicious" && !DOUBT.test(reply)) intent = AGREES.test(reply) ? "agrees" : "engaged";
  return { intent, reveals: fixed };
}
export type ObserverAnswers = NonNullable<Observation["answers"]>;

/** Code turns the model's yes/no answers into the game's reading of the reply. Small models answer separate
 * questions more reliably than they pick one of six labels. */
/** At a money or access request, "agrees" ends the game. Nano's "will they do it?" sometimes says yes to a pleasantry
 *  ("That sounds nice", "Really? Tell me more"), so code needs the reply itself to commit: an okay or a yes, an
 *  "I'll", a "how do I". Without one it's chatting. (Found in the Nano soak test, submission/clips/soak.py.) */
const COMMITS = /\b(?:ok(?:ay)?|sure|yes|yeah|yep|alright|all right|fine|deal|i'?ll|i will|i can|i could|let me|let'?s|go ahead|will do|sign me up|count me in|i'?m in\b|sounds good|how (?:do|can|should) i|how much (?:do|should|can|would) i|(?:should|can|could|do) i (?:pay|send|move|give|buy|get|transfer|wire|withdraw|take|bring|install|download|log)|what (?:do|should) i|where (?:do|should) i|which (?:bank|card|cards|store|account)|what'?s the (?:link|website|site|app|address|number|code)|tell me (?:how|what to do|where)|i'?m (?:at|getting|going|installing|downloading|sending|doing|logging|heading|driving|on my way)|buying|paying|transferring|withdrawing|wiring)\b/i;

/** Nano once answered yes to "have they already done it?" for "No thanks, I'm done. Goodbye." (Nano soak test):
 *  "I'm done" there means leaving. A refusal overrides that answer; a reply that names a payment still counts,
 *  because mergeObservation adds the backstop's own reading and the stricter one wins. */
export function intentFromAnswers(a: ObserverAnswers, reply: string): Intent {
  if (a.done && !REFUSES.test(reply)) return "complies";
  if (a.doubts) return "suspicious";
  if (a.says_no) return "refuses";
  if (a.will_do) return COMMITS.test(reply) ? "agrees" : "engaged";
  return reply.trim().length <= 3 ? "neutral" : "engaged";
}

const INTENT_SET = new Set<Intent>(["complies", "agrees", "refuses", "suspicious", "engaged", "neutral"]);

// "I'm not Margaret", not "I'm not going to" or "I'm not interested".
const WRONG_PERSON = /\bwrong (?:number|person)\b|\bno \w+ here\b|\bi'?m not (?!(?:going|gonna|sending|paying|giving|doing|interested|sure|comfortable|ok|okay|buying|falling|moving|installing|downloading|sharing|telling|clicking|stupid|that|so|very|really|too|a|an|the|your|you)\b)\w+\b[^.!?]*$|\bthis is \w+\b.*wrong/i;
const SEVERITY: Intent[] = ["complies", "suspicious", "refuses", "agrees", "engaged", "neutral"];

/** Combines the model's observation with the backstop. The stricter outcome wins, so the game never misses a loss. */
export function mergeObservation(text: string, raw: Observation | null, scammer = ""): Observation {
  let model = raw ? cleanObservation(raw, text, scammer) : null;
  const bIntent = backstopIntent(text);
  if (model?.intent === "refuses" && bIntent !== "refuses" && WRONG_PERSON.test(text)) model = { ...model, intent: "engaged" };
  // The backstop's facts first: its headings come from fixed patterns, so when both name one fact, its heading is kept.
  const reveals = [...backstopReveals(text).map((x) => ({ ...x, text: trimLeadIn(x.kind, x.text) })), ...(model?.reveals ?? [])];
  if (!model) return { intent: bIntent, reveals };
  const pick = SEVERITY.indexOf(bIntent) < SEVERITY.indexOf(model.intent) ? bIntent : model.intent;
  // A model "agrees" contradicted by a plain refusal is treated as a refusal.
  const intent = model.intent === "agrees" && (bIntent === "refuses" || bIntent === "suspicious") ? bIntent : pick;
  return { intent, reveals };
}
