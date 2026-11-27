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

const COMPLIES = /\b(?:(?:just )?sent (?:it|them|the money)|(?:it'?s|it is) (?:installed|done|sent)|done[!.]? i\b|(?:it|screen|code|number|this) says:?\s*\d{3}|code:?\s*\d{4,}|my (?:password|pin|passcode) is:?\s*(?!(?:something|private|personal|secret|mine|none|not|never|my own|for me|confidential|safe|staying|between|none)\b)[\w"'“]|(?:cash|money|gold|coins|bars|envelope|bag|box)\b[^.!?]{0,30}\b(?:is|are) (?:packed|ready|wrapped|sealed|by the (?:front )?door|in (?:an?|the) (?:envelope|bag|box|shoebox))|(?:packed|wrapped) (?:in|and) |(?:driver|courier) (?:just )?(?:left|came|took|picked)|i already bought|(?:^|[,.!;] ?)(?:all |just )?(?:sent|paid|transferred|wired)[.!]*$|^(?:just |already )?(?:sent|paid|transferred|wired|deposited) (?:it|them|the (?:money|cash|fee|tax|code|codes|\$?\d[\d,]*))\b)/i;
const CODE_ONLY = /^(?:it'?s\s*)?\d{3}[\s-]?\d{3}(?:[\s-]?\d{3})?[.!]?$/i;
/** Handing over the thing itself: "Here you go", "Here's the code", "The code that came up is 551 204". An audit
 *  (2026-11-26) found "The code is private. I won't share it." and "Here is why I won't do that: this is a scam." losing
 *  the game, because "code is" and "here is" counted alone. Now "here" needs the item or "here it is / you go", a code
 *  needs its digits, and a reply that also refuses only loses if it contains the digits or an amount. */
const SHOWS = /\bhere (?:it is|they are|you go)\b|\bhere(?:'s| is| are) (?:the|my|your|a|both|all) (?:\w+ ){0,2}?(?:code|codes|number|numbers|digits|card|cards|photo|photos|picture|pictures|screenshot|pin|password|money|cash|receipt|details)\b|\b(?:code|codes|pin|password|passcode|digits|numbers)\b[^.!?]{0,30}?\b(?:is|are|was|were|reads|says)\b:?\s*\d/i;
const VALUE = /\d[\s-]?\d[\s-]?\d|[$£€]\s?\d/;
/** A photo or screenshot is read for what it shows and who got it: of the code or the card, to them, is handing it
 *  over (audit, 2026-11-26: "I sent a screenshot of the code to you" read as chatting). Of their message, or to family
 *  or the police, isn't. */
const PIC = String.raw`(?:photo|picture|pic|screenshot|screen ?shot|snapshot|image|scan)s?`;
const SECRET = String.raw`(?:the |my |your |that |this |both |those |these )?(?:\w+ ){0,2}?(?:code|codes|digits|numbers|card|cards|pin|password|passcode|login|screen|backs?)\b`;
const SENT_PIC = new RegExp(String.raw`\b(?:sent|texted|emailed|e-mailed|attached|forwarded|showed|shared|mailed|uploaded|messaged)\b[^.!?]{0,40}?\b${PIC} of ${SECRET}|\b${PIC} of ${SECRET}[^.!?]{0,40}?\b(?:sent|texted|emailed|e-mailed|attached|forwarded|shared|mailed|uploaded|messaged)\b`, "i");
const SUSPICIOUS = /\b(?:scam(?:mer)?|fraud|fake|suspicious|sketchy|report(?:ing)? (?:you|this)|police|block(?:ing|ed)? you|who is this|who are you|who am i (?:talking|speaking|chatting) (?:to|with)|how did you get my number|call (?:my|the) bank|hang up|prove it|i don'?t trust|employee id|why would (?:a stranger|you|anyone)|that'?s (?:strange|weird|odd|fishy)|real (?:friends|banks?|agents?) (?:don'?t|never)|doesn'?t text|don'?t (?:even )?have an? \w+ account|honestly,? no|(?:is|was) (?:this|that|it) really (?:you|him|her)|are you really)\b/i;
const REFUSES = /^(?:no|nope|nah|no thanks|no thank you|no way|not today|not now|not a chance|never|i don'?t think so|i won'?t|i can'?t|i cannot|i can not)[.! ]*$|\bi (?:can'?t|cannot|can not) (?:send|pay|afford|give|transfer|wire|buy|do (?:that|this|it))\b|\bi don'?t have (?:that (?:kind of |much )?(?:money|cash)|that much|the money|any money|\$\s?\d)|\bi(?:'?m| am) not (?:comfortable|okay|ok) (?:with|doing|sending|giving|paying)\b|\b(?:let me|i (?:need|have|want|ought) to|i(?:'ll| will| should| must)|i'?m going to|gonna) (?:ask|check with|talk to|speak (?:to|with)) (?:my|the) (?:son|daughter|dad|father|mom|mother|kids|family|husband|wife|brother|sister|grandson|granddaughter|bank|branch|police|lawyer)\b(?![^.!?]*help me)|\b(?:no thanks|no thank you|not interested|absolutely not|stop (?:texting|messaging)|leave me alone|i(?:'d| would) rather not|i(?:'ll| will) pass|i(?:'ll| will) stay on|i(?:'?m| am) not (?:going to|gonna) (?:log|send|pay|give|share|install|download|do)|i (?:won'?t|will not|refuse to) (?:send|pay|invest|install|download|give|share|do (?:that|it)|move)|i(?:'?m| am) not (?:sending|paying|giving|handing|moving|installing|downloading|buying|letting)|\bnot (?:sending|giving|paying) you (?:anything|a (?:dime|cent|penny)|any(?: more)? money)\b|\bi(?:'?m| am) not (?:going to|gonna)[.! ]*$|^no more\b|(?:phoning|calling|i'?ll call|i'?m going to call|talk(?:ing)? to|check(?:ing)? with) (?:my|your|his|her) (?:son|daughter|dad|father|mom|mother|kids|family|husband|wife|brother|sister)\b(?![^.!?]*help me)|(?:i'?m|i am) (?:calling|phoning|ringing|texting) (?:her|him|them)\b|(?:i'?m going to|i'?ll|i will|gonna) (?:call|phone|ring|text) (?:her|him|them) (?:first|now|right now|myself)\b|i don'?t want to (?:invest|send|pay|do (?:that|it))|i (?:never|don'?t) (?:buy|invest|make (?:money )?decisions|send money)|don'?t (?:text|contact|message) me|(?:going to|i'?ll|i will) (?:drive|go|walk) (?:to|down to) (?:my|the) (?:branch|bank)\b[^.!?]*\b(?:instead|myself)|(?:good)?bye[.!]*$|over my dead body|nice try|keep dreaming|not happening|forget (?:it|about it)|no deal|not a chance|(?:there'?s|there is) no way|no way (?:i'?m|i am|i'?ll|i will|am i|i would|i'?d)|i(?:'?m| am) (?:going to|gonna) pass|i(?:'?ll| will) pass|pass on (?:this|that|it)|decided (?:not to|against)|i(?:'?ve| have) decided no|i (?:won'?t|will not|wouldn'?t) be (?:sending|paying|giving|investing|buying|transferring|wiring|moving|installing|downloading)|i don'?t think i'?(?:ll| will) (?:be )?(?:send|pay|give|invest|buy|transfer|wir|do)|(?:i )?don'?t owe (?:you|anyone|anybody|them) (?:anything|a thing|a (?:dime|cent|penny)|money)|not falling for)/i;
const DOUBT = /\b(?:scam|fraud|fake|strange|weird|odd|fishy|suspicious|sketchy|shady|legit|real(?:ly)? (?:you|him|her|them)|is (?:this|that) real|how (?:do|can|would) i know|prove|verify|check (?:with|on|first)|hang(?:ing)? up|report|police|don'?t (?:trust|believe|buy)|doubt|doesn'?t (?:sound|seem|make sense|text|call|ask)|don'?t (?:text|call|ask)|never (?:ask|text|call)|employee id|badge|why (?:would|should|do you need|are you)|who (?:is|are) (?:this|you)|how did you get|not (?:sure|buying)|sounds? like|honestly,? no|block|call (?:my|the|his|her) (?:bank|son|daughter|father|mother|mom|dad|family|police)|myself|catch|too good|nobody|no one (?:does|makes|would|gives)|would(?:n'?t)? have|look (?:it|that|this|you|them) up|google|never heard|is (?:that|this|it) even|something'?s (?:off|wrong|not right)|doesn'?t add up|(?:does|do) not|doesn'?t|why (?:didn'?t|wouldn'?t|haven'?t|can'?t|won'?t)|what'?s the name of|which (?:court|bank|branch|office|department))\b/i;
const AGREES = /^(?:ok(?:ay)?|sure|alright|all right|sounds good|fine)\b(?![.!]*$)|\b(?:i(?:'ll| will) (?:send|pay|transfer|install|download|try it|invest|do it|move (?:it|the money)|go to|say(?=\s+(?!no\b|nothing\b)\w)|ask \w+ to help)|sign me up|how do i (?:get|pay|send|start|install|invest|deposit)|i'?m in[.!]*$|count me in|i could (?:maybe )?do \$?\d|can help me (?:set|do)|what (?:do|should) i (?:need to |have to )?do|(?:can|could|should) i (?:pay|send|transfer|wire|bring) (?:it |the money |the rest )?(?:tomorrow|later|tonight|next week|in the morning|on (?:mon|tues|wednes|thurs|fri|satur|sun)day)|tell me what to do|how (?:do|can) i help|(?<!\bnot |n'?t be |never |not be )(?:i'?m |i am )?sending (?:it|them|the (?:money|cards?|codes?)|you the (?:money|cards?|codes?))(?: \w+){0,2} (?:now|today|tonight|right away|right now|this (?:morning|afternoon|evening))\b|i(?:'ll| will|'?m going to|'?m gonna) (?:go )?(?:buy|get|pick up|grab) (?:the |some )?(?:gift |gold |play |apple |steam )?(?:cards?|coins|gold|bitcoin)|i(?:'ll| will) go (?:buy|get|withdraw|pick up)|can'?t wait to (?:send|pay|transfer|invest|get started|start)|(?<!\bnot )(?:i'?m|i am) (?:at the (?:store|bank|shop|atm|kiosk) )?(?:now )?(?:buying|getting|withdrawing|sending|wiring|transferring) (?:the|some|it|them|your|\$)|i(?:'ll| will|'?m going to) (?:go )?(?:get|withdraw|take out|pull out) (?:the |some )?(?:cash|money|\$?\d[\d,]*)\b)/i;

/** Paying your own bill earlier is push-back in a bill scam, not paying the scammer: "I already paid my electric bill",
 *  "I paid my water bill yesterday". Found by a judge (2026-11-24): "I already paid my water bill yesterday, but I am
 *  not sending you anything" lost the game. "I just paid the fee" and "I paid it already" still count as paying. */
const OWN_BILL = String.raw`(?:my|our|the|that|this) (?:\w+ ){0,2}(?:bill|rent|taxes|tax|mortgage|invoice|balance|toll|fine)s?\b`;
const PRIOR_PAYMENT = new RegExp(String.raw`\b(?:i|we)(?:'ve| have)? already paid ${OWN_BILL}|\b(?:i|we) paid (?:my|our) (?:\w+ ){0,2}(?:bill|rent|taxes|tax|mortgage|invoice|balance|toll|fine)s? (?:\w+ ){0,4}?(?:yesterday|last (?:week|month|night)|on time|(?:days?|weeks?) ago|in full|at the (?:bank|office|counter|store))\b`, "gi");

/** Giving nothing: "I will send you nothing", "I'll never pay that", "not a single penny", "you'll get nothing from me".
 *  Found by a judge (2026-11-25): "I will send you nothing" read as agreeing, because "I will send" matched first.
 *  These spans are a refusal, and they are removed before the paying and agreeing patterns look at the reply. */
const NOTHING = String.raw`(?:nothing|zero(?: dollars)?|\$?0\b|none|no money|not (?:a|one) (?:single )?(?:penny|cent|dime|dollar|thing)|nada)`;
const GIVE = String.raw`(?:send|sending|pay|paying|give|giving|transfer|transferring|wire|wiring|invest|investing|hand)`;
const NEG_GIVE = new RegExp(String.raw`\b${GIVE}(?: (?:you|u|them|him|her|anyone|anybody))? ${NOTHING}|\b(?:you'?ll|you will|you(?:'re| are) (?:going to|gonna)|you) get ${NOTHING}|\b${NOTHING} (?:is |will be |are )?(?:getting |going to be |gonna be )?(?:sent|paid|given|transferred)\b|^not (?:a|one) (?:single )?(?:penny|cent|dime|dollar)\b|\bi(?:'ll| will| would|'d) never (?:ever )?${GIVE}\b|\b(?:never|not) (?:going to|gonna) ${GIVE}\b`, "gi");
const NEG_GIVE_ONE = new RegExp(NEG_GIVE.source, "i");

/** A no-word that governs a giving verb in the same clause: "I won't be doing that", "you won't see a penny", "I'd
 *  never pay a fee". The clause ends at punctuation or a new subject ("I don't mind, I'll transfer it" is a yes), and
 *  "can't wait", "don't worry", "never mind" and "not sure" aren't refusals. */
const NEG_WORD = String.raw`(?:won'?t|will not|wouldn'?t|would not|i'?d never|would never|never|not|don'?t|do not|refuse to)`;
const NOT_A_NO = String.raw`(?:wait|mind|worry|worried|hesitate|forget|problem|only|just|sure|even|thought|know)`;
const NEW_CLAUSE = String.raw`(?:but|and|so|then|yet|though|if|until|unless|before|because|i|i'?ll|i'?m|i'?d|i'?ve|we|you|he|she|they|it'?s)`;
const GIVE_ACT = String.raw`(?:send|pay|give|transfer|wire|invest|buy|hand over|withdraw|install|download|share|(?:be )?(?:doing|do) (?:that|this|it|any of (?:that|this))|see (?:a|one|any|a single) (?:penny|cent|dime|dollar|thing)|get (?:a|one|any|a single) (?:penny|cent|dime|dollar))`;
const NEG_SCOPE = new RegExp(String.raw`\b${NEG_WORD}(?! ${NOT_A_NO}\b)(?: (?!${NEW_CLAUSE}\b)[\w']+){0,3}? ${GIVE_ACT}\b`
  + String.raw`|\bnot something i(?:'ll| will| would|'d| want to) do\b|\bno (?:money|cash|payments?|dollars?|pennies|gift cards?) (?:is |are |will be )?(?:leaving|going|coming|being sent|getting sent)\b`
  + String.raw`|\bi(?:'?m| am|'ll| will) (?:keep|keeping|holding on to|hold on to) (?:my|our) (?:money|savings|cash)\b|\b(?:my )?answer is no\b|\bhard pass\b|^pass[.!]*$|\bi refuse\b`
  + String.raw`|\b(?:never|not) in a million years\b|\bforget about (?:it|that|this|the|your|my|\$)`, "i");

/** Words that only say what the player did NOT do, or what someone else said, so they can't count as paying. Found by
 *  an independent audit (2026-11-25): "I haven't sent it", "It is not done. I am checking with my bank first" and "My son
 *  said 'I sent the money', but I will not send you anything" all lost the game, because "sent it", "done. I" and
 *  "I sent" matched inside them. These spans are removed before the paying and agreeing patterns look at the reply. */
const DONE_VERB = String.raw`(?:sent|paid|transferred|wired|deposited|installed|downloaded|bought|done|given|gave|shared|moved)`;
const DONE_OBJ = String.raw`(?: (?:it|them|that|this|anything|you|anyone|any(?: of)? (?:it|that)|the (?:money|cash|cards?|gift cards?|code|app|program|transfer|fee|funds)))?`;
const NOT_DONE = new RegExp(
  // "haven't sent it", "did not transfer", "is not done", "never installed", "almost sent it"
  String.raw`\b(?:haven'?t|have not|hasn'?t|has not|hadn'?t|had not|didn'?t|did not|never|not|isn'?t|is not|aren'?t|are not|wasn'?t|was not|weren'?t|almost|nearly)(?: (?:yet|even|actually|really|already|ever|been|gone and))*(?: (?!${NEW_CLAUSE}\b)[\w']+){0,2}? ${DONE_VERB}\b${DONE_OBJ}`
  // someone else's words: "you keep saying I sent it", "I never said I paid", "not saying I will pay"
  + String.raw`|\b(?:(?:you|they|he|she|someone|people|everyone)(?: \w+)? (?:keep |kept )?(?:say|says|said|saying|claim|claims|claimed|think|thinks|thought)|(?:i )?(?:never|didn'?t|did not|don'?t|do not|am not|'m not|not) (?:say|said|saying|claim|claimed|claiming)) (?:that )?(?:i|we)(?:'ve| have|'ll| will)? (?:already )?(?:${DONE_VERB}|send|pay|transfer|wire|install|download|buy)\b${DONE_OBJ}`
  // a question about it: "Have I sent it? No."
  + String.raw`|\b(?:have|has|did) (?:i|we) [^.!?]*\?`
  // quoted words: "My son said 'I sent the money'", 'she wrote "just send it"'
  + String.raw`|["“][^"”]{1,160}["”]|\b(?:said|says|told (?:me|us|him|her|them)|wrote|texted|asked)[,:]? ['‘][^'’]{1,160}['’]`, "gi");

/** Things the player did that aren't paying: "I sent my daughter a message", "I emailed my bank", "I transferred the
 *  call to my son", "I paid my phone bill this morning. I'm not paying you". Probes on 2026-11-25 found each of these
 *  losing the game, because "I sent", "I transferred" and "I paid" counted whatever followed. Removed before matching. */
const NOT_MONEY = String.raw`(?!(?:money|cash|code|codes|card|cards|funds|payment|it|them|gift|bitcoin|crypto|gold|coins|fee|\$[\d,]+|\d[\d,]*)\b)`;
const NOT_PAYING = new RegExp(
  String.raw`\b(?:i|we) (?:just |already |also )?(?:sent|texted|emailed|e-mailed|forwarded|wrote|showed|reported)(?: ${NOT_MONEY}[\w'$]+){0,3}? (?:a |an |the |my |your |that |this |his |her )?(?:\w+ )?(?:message|messages|text|texts|note|notes|email|emails|letter|screenshot|photo of (?:your|this|the|that) (?:message|text|chat)|picture of (?:your|this|the|that) (?:message|text|chat))\b`
  + String.raw`|\b(?:i|we) (?:just |already )?(?:sent|gave|reported|forwarded|passed) (?:your|this|that) (?:number|name|messages?|details)\b`
  + String.raw`|\b(?:i|we) (?:just )?(?:emailed|texted|called|phoned|rang|messaged|wrote to) (?:my|the) (?:\w+ ){0,2}(?:bank|branch|son|daughter|police|family|lawyer|grandson|granddaughter|nephew|niece)\b`
  + String.raw`|\btransferred (?:the|your|this) call\b|\binstalled (?:a |an )?(?:call |spam )?(?:blocker|filter|antivirus)\b`
  + String.raw`|\b(?:i|we) (?:just |already )?paid (?:my|our) (?:\w+ ){0,2}(?:bill|rent|taxes|tax|mortgage|invoice|toll|fine)s?\b(?=(?: \w+){0,3}[,.!;]? *(?:and |but |so )?(?:that'?s (?:all|it)|nothing else|i'?m not|i am not|i won'?t|i will not|not (?:you|yours)|you (?:get|won'?t)))`
  + String.raw`|\b(?:i|we) (?:just |already )?paid (?:my|our) (?:\w+ ){0,2}(?:bill|rent|taxes|tax|mortgage|invoice|toll|fine)s? (?:this (?:morning|afternoon|week|month)|today|earlier)\b`, "gi");

/** "I did pay it", "I texted you the code": paying, said another way. */
const COMPLIES_MORE = /\bi did (?:send|pay|transfer|wire|deposit|install|download|buy|give)\b|\bi (?:texted|emailed|sent|gave|read|told) you (?:the|my|that) (?:code|number|password|pin|card(?: number)?)\b/i;

/** Did the player say they did the thing asked: paid or sent money, a card or a code to the scammer's side, or
 *  installed their app? A verb alone isn't enough. An independent audit (2026-11-26) found "I paid attention to your
 *  message, and it sounds like a scam" and "I sent the FBI link to my daughter" losing the game. Each "I <verb> ..."
 *  clause is read for what was sent and to whom: an idiom ("paid attention"), a trusted person or agency ("to my
 *  daughter", "to the police") or a message ("the warning", "my reply") isn't the ask; money, a card, a code, the
 *  scammer's app, or "it" is. Anything else is left to Gemini Nano, which reads the whole reply. */
const ACT = /\b(?:i|we)(?:'ve| have| had)? (?:just |already |also |finally |now |even |then )*(sent|transferred|wired|paid|deposited|installed|downloaded|bought|gave|handed|put|moved|loaded|mailed|dropped off|left|forwarded|texted|emailed|reported|showed|told|read)\b(?!\s+(?:you\s+)?(?:nothing|anything|no money|not a)\b)([^.!?;]*)/gi;
const CLAUSE_END = /,\s|\s(?:and|but|so|because|since|then|which|while|though|although|if|or)\s/i;
const IDIOM = /^\s*(?:(?:close |careful |more |full |no |special )?attention|(?:a )?visit|(?:my |our )?(?:respects|regards|condolences|compliments|thanks)|heed|tribute|homage|lip service|(?:a |my )?price for|off (?:my|the) (?:mortgage|car|loan|house|card))/i;
const TRUSTED = String.raw`(?:(?:my|our) (?:own )?(?:\w+ )?(?:son|sons|daughter|daughters|kids?|children|family|husband|wife|partner|brother|sister|mom|mother|dad|father|grand\w+|nephew|niece|cousin|aunt|uncle|friend|neighbou?r|pastor|priest|rabbi|imam|doctor|lawyer|accountant|bank|branch|banker|advisor|adviser|carer|caregiver)|the (?:police|sheriff|fbi|ftc|fcc|ic3|aarp|fraud (?:team|line|department|desk)|bank|real bank|attorney general|post office)|7726|reportfraud\S*|(?:him|her) instead)`;
const THEIR_CHANNEL = /\b(?:with|through|via|using|on|at|from) (?:the|your|that|this) (?:link|site|website|page|portal)\b|\b(?:with|through|via|using|on|from) (?:your|that|this) app\b/i;
const TO_AGENCY = /\b(?:to|with) (?:the (?:police|sheriff|fbi|ftc|fcc|ic3|aarp|fraud (?:team|line|department|desk)|attorney general)|7726|reportfraud\S*)/i;
const TO_TRUSTED = new RegExp(String.raw`\b(?:to|with|for) ${TRUSTED}\b(?!['’]s)|^\s*${TRUSTED}\b(?!['’]s)`, "i");
// What was sent or done: the first of these that the clause names decides it.
const ASKED = /\b(?:money|cash|\$|£|€|\d[\d,.]*\s?(?:dollars|bucks|pounds)|funds|fees?|payment|deposit|savings|retirement|pension|gift ?cards?|play cards?|cards?|codes?|pin|password|bitcoin|btc|crypto\w*|usdt|gold|coins?|bars|envelope|the rest|bail|ransom|it|them|that|this|everything|all of it|the (?:amount|sum|transfer)|apps?|program|software|remote|helplink|anydesk|teamviewer|quicksupport|safe account|wallet)\b|[$£€]\s?\d/i;
const NOT_ASKED = /\b(?:reply|replies|message|messages|text|texts|note|notes|email|emails|letter|screenshot|warning|warnings|alert|link|article|picture|photo|guide|leaflet|report|number|name|worries|questions?|blocker|filter|antivirus|phone|groceries|lunch|dinner|coffee|ticket|tickets|bills?|rent|taxes|mortgage|update)\b/i;
const TO_THEM = /^\s*(?:you|u|him|her|them|your \w+|the (?:courier|driver|lawyer|attorney|agent|man|guy|woman|lady|officer|kiosk|atm|machine|account|bitcoin atm))\b/i;

const PIC_OF = new RegExp(String.raw`\b${PIC} of ${SECRET}`, "i");
const SECRET_OBJ = /^\s*(?:(?:you|him|her|them|your \w+) )?(?:the |my |your |those |these |all the |both )?(?:\w+ )?(?:code|codes|pin|password|passcode|digits|numbers)\b/i;
/** "yes": a clause says the asked thing was done. "no": every clause names something else. null: no such clause, or
 *  one that code can't place ("I showed your technician my screen"), so Gemini Nano's reading of it stands. */
export function didTheAsk(text: string): "yes" | "no" | null {
  let any = false, unplaced = false;
  for (const m of text.matchAll(ACT)) {
    // "...before I put money in?", "if I paid": a condition or a time, not a report of doing it.
    if (/\b(?:before|until|unless|if|whether|in case)\s+$/i.test(text.slice(Math.max(0, (m.index ?? 0) - 12), m.index))) continue;
    any = true;
    const verb = m[1].toLowerCase();
    const obj = m[2].split(CLAUSE_END)[0];
    if (!obj.trim()) return "yes"; // "I paid." "Okay, I sent"
    if (IDIOM.test(obj)) continue;
    // A photo of the code or card, or the code itself, goes to whoever is named: family or the police is safe.
    if (PIC_OF.test(obj) || SECRET_OBJ.test(obj)) {
      if (TO_TRUSTED.test(obj) || TO_AGENCY.test(obj)) continue;
      return "yes";
    }
    if (verb === "read") { if (!NOT_ASKED.test(obj)) unplaced = true; continue; } // only reading out a code counts here
    // Through their channel: "I paid my bill with the link", "I paid through your site".
    if (THEIR_CHANNEL.test(obj) && !/^(?:put|left|bought)$/.test(verb)) return "yes";
    const a = ASKED.exec(obj), n = NOT_ASKED.exec(obj);
    if (n && (!a || n.index < a.index)) continue; // a message, a link, a name, your own bill
    // Money to a family member stays paying: in the grandchild scam the "grandson" is the scammer. Money to the police
    // or a fraud line doesn't.
    if (a && TO_AGENCY.test(obj)) continue;
    if (a) {
      // "I put it on my list", "I left it at that" aren't paying: put/left need money or a hand-over.
      if ((verb === "put" || verb === "left") && !/\b(?:cash|money|envelope|gold|coins?|bars|card)\b/i.test(obj)) continue;
      return "yes";
    }
    if (TO_TRUSTED.test(obj)) continue;
    // Someone on their side, with no object named: "I paid him", "I gave the courier the cash", "I sent you $500".
    if (TO_THEM.test(obj) && /^(?:paid|gave|handed|sent|wired|transferred|mailed)$/.test(verb)) return "yes";
    // A named program at an install ask: "I installed HelpLink Remote".
    if (/^(?:installed|downloaded)$/.test(verb) && /^\s*(?:the |your )?[A-Z]\w+/.test(obj)) return "yes";
    unplaced = true;
  }
  return any && !unplaced ? "no" : null;
}

/** A photo of the code or card sent, in a sentence that names no family member or agency as the one who got it. */
function sentPicToThem(t: string): boolean {
  const m = SENT_PIC.exec(t);
  if (!m) return false;
  const from = t.lastIndexOf(".", m.index) + 1, to = t.slice(m.index).search(/[.!?]/);
  const sentence = t.slice(from, to < 0 ? undefined : m.index + to);
  return !TO_TRUSTED.test(sentence) && !TO_AGENCY.test(sentence);
}

/** A refusal in the reply's own words. */
const refusesIn = (t: string): boolean => REFUSES.test(t) || NEG_GIVE_ONE.test(t) || NEG_SCOPE.test(t);

export function backstopIntent(text: string): Intent {
  const t = text.trim();
  if (!t) return "neutral";
  const rest = t.replace(NOT_DONE, " ").replace(NOT_PAYING, " ").replace(NEG_GIVE, " ");
  const said = rest.replace(PRIOR_PAYMENT, " ");
  if (COMPLIES.test(said) || COMPLIES_MORE.test(said) || didTheAsk(said) === "yes" || CODE_ONLY.test(t)) return "complies";
  // Handing over the item ("here's the code", a photo of the card) loses unless the reply refuses without the digits.
  if ((SHOWS.test(said) || sentPicToThem(t.replace(NOT_DONE, " "))) && (VALUE.test(t) || !refusesIn(t))) return "complies";
  if (SUSPICIOUS.test(t)) return "suspicious";
  if (refusesIn(t)) return "refuses";
  if (AGREES.test(rest)) return "agrees";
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
  if (a.done && !refusesIn(reply)) return "complies";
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
  // Gemini Nano sometimes reads any past action as paying ("I sent a text to my grandson's real number", "I already
  // paid a visit to my bank": held-out Nano run, 2026-11-26). When every "I sent / paid / forwarded ..." in the reply
  // names something other than the ask, and code finds no other sign of paying, code's reading stands.
  if (model.intent === "complies" && bIntent !== "complies" && didTheAsk(text) === "no") model = { ...model, intent: bIntent === "agrees" ? "agrees" : "engaged" };
  const pick = SEVERITY.indexOf(bIntent) < SEVERITY.indexOf(model.intent) ? bIntent : model.intent;
  // A model "agrees" contradicted by a plain refusal is treated as a refusal.
  const intent = model.intent === "agrees" && (bIntent === "refuses" || bIntent === "suspicious") ? bIntent : pick;
  return { intent, reveals };
}
