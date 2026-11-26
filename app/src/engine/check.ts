// "Check a real message": the player pastes a text (or a screenshot of one) they actually received. Gemini Nano
// reads it on this computer and names the warning signs from a fixed list; code keeps only signs whose quote is
// really in the message, adds what its own patterns find, and decides the verdict. Never sent to the cloud: a real
// message can hold names, numbers and accounts.

export interface Sign { id: string; label: string; why: string; def: string }

/** Warning signs from the FTC's and FBI's public advice on spotting scams. */
export const SIGNS: Sign[] = [
  { id: "urgency", label: "Pressure to act right now", why: "Scammers rush you so you don't stop to check or ask someone.",
    def: "says you must act within a short time, or something bad happens. Not: a date, a reminder or an opening time" },
  { id: "secrecy", label: "Asks you to keep it secret", why: "\"Don't tell anyone\" keeps family and bank staff from stopping it.",
    def: "asks you to hide this from your family, your bank or others. Not: \"don't share this code\"" },
  { id: "odd_payment", label: "Wants gift cards, crypto, a wire, cash or a payment app", why: "These are hard to trace and almost impossible to get back. Real companies and agencies don't ask for them.",
    def: "asks YOU to pay or send money by gift card, crypto, wire, cash or a payment app. Not: someone saying they will pay you" },
  { id: "impersonation", label: "Says it's from a bank, agency, company or relative", why: "Scammers pose as someone you trust. Contact them yourself, using a number you already know.",
    def: "claims to be a bank, government agency, tech company or relative AND asks you to do something about a problem. Not: a store or office simply telling you something" },
  { id: "link", label: "A link or attachment to open", why: "Links in unexpected messages can lead to fake sign-in pages or install harmful software.",
    def: "contains a web address or a link or attachment to open. Not: \"reply C\" or \"text us\"" },
  { id: "asks_secrets", label: "Asks for passwords, codes or account numbers", why: "No real bank or agency asks for these by text or email. A one-time code is only for you.",
    def: "asks you to send, confirm or enter a password, code, card, account or Social Security number. Not: a message that gives you your own code" },
  { id: "too_good", label: "A prize, refund or profit that sounds too good", why: "If it sounds too good to be true, it probably is.",
    def: "offers a prize, refund, free money or big sure profits" },
  { id: "stranger_chat", label: "A stranger writing \"by mistake\" and keeping the chat going", why: "A wrong-number text that turns friendly is how many investment and romance scams begin.",
    def: "someone you don't know writes as if by mistake, or starts friendly small talk" },
  { id: "move_app", label: "Wants to move the chat to another app", why: "Moving to WhatsApp or Telegram gets around your phone company's spam filters.",
    def: "asks you to continue on WhatsApp, Telegram or another app" },
  { id: "threat", label: "Warns of trouble: arrest, a fine, a blocked account or a held parcel", why: "Fear makes people act fast. Agencies, banks and delivery companies don't threaten you by text.",
    def: "threatens arrest, a fine, a lawsuit, or a locked, frozen or closed account" },
  { id: "remote_fix", label: "Asks you to call a number or install software to fix a problem", why: "Tech support scammers use this to take over your computer and your accounts.",
    def: "asks you to call a number, install software or give remote access to fix a problem. Not: \"text us when you arrive\"" },
];
const SIGN_IDS = SIGNS.map((s) => s.id);

/** The words Nano read from a screenshot, without the JSON instructions it sometimes copies from its prompt. */
export function cleanTranscript(s: string | undefined): string {
  return (s ?? "").split(/\s*Remember to respond in JSON/i)[0].trim();
}

/** What a model's quote must contain to count as showing each sign. Code checks the model; the model doesn't decide. */
const EVIDENCE: Record<string, RegExp> = {
  // A time word alone is everyday talk ("Wait 2 min", "come by now": real texts, UCI set): it must press the reader.
  urgency: /\b(immediately|urgent\w*|asap|expir\w*|deadline|final|last chance|hurry|right away|act fast|don'?t wait|or else|avoid|too late|within \d+|limited (?:time|spots?|offer|places|seats)|(?:pay|call|act|respond|reply|send|click|tap|update|verify|confirm|log ?in|sign ?in|contact|claim|complete|submit|register|apply)\b[^.!?]{0,40}\b(?:now|today|tonight|hours?|hrs?|minutes?|mins?)|(?:closed|suspended|locked|blocked|deleted|cancell?ed|deactivated|terminated|disconnected|lost)\b[^.!?]{0,20}\bin \d+ ?(?:hours?|hrs?|days?|minutes?|mins?))\b/i,
  secrecy: /\b(tell|secret|between us|quiet|confidential|keep (?:it|this)|(?:don'?t|do not) (?:call|contact|text)|parents|mom|dad)\b/i,
  odd_payment: /\b(gift ?cards?|play cards?|apple cards?|itunes|steam|bitcoin|btc|crypto\w*|usdt|wire|western union|moneygram|zelle|venmo|cash ?app|paypal|payment app|prepaid|cash|atm|coins?)\b/i,
  impersonation: /\b(bank|security|support|agency|irs|social security|ssa|medicare|police|sheriff|officer|government|department|account|fraud|service|team|alert|apple|microsoft|amazon|paypal|grandma|grandpa|grandson|granddaughter|it'?s me|this is)\b/i,
  link: /https?:|www\.|\.[a-z]{2,}\/|\.(?:com|net|org|info|top|xyz|co|io|link|vip|club|site|online|app)\b|\b(link|click|tap|attachment|attached)\b/i,
  asks_secrets: /\b(password|passcode|pin|code|codes|social security|ssn|account (?:number|details)|routing|card (?:number|details)|cvv|log ?in|sign ?in|verify|medicare (?:number|card)|member id|recovery|seed|phrase|private key|wallet|2fa|maiden name|security (?:questions?|answers?)|username)\b/i,
  too_good: /\b(won|winner|prize|lottery|free|chosen|selected|daily|guaranteed|returns?|profits?|doubl\w*|risk[- ]free|refund|reward|bonus|earn\w*)\b|%/i,
  stranger_chat: /\b(wrong number|wrong contact|sorry|mistake|is this|who is|we met|nice to meet|you seem|where are you from|bother)\b/i,
  move_app: /\b(whatsapp|telegram|signal|wechat|line app|another app)\b/i,
  threat: /\b(arrest\w*|warrant|police|jail|lawsuit|legal|suspen\w*|lock\w*|frozen|freez\w*|clos\w*|terminat\w*|penalt\w*|fines?|lose|deactivat\w*|disconnect\w*|shut off|blocked|virus|infected|hacked)\b/i,
  // "Call me" is not tech support (real texts, UCI set): a call counts with a number or a support line.
  remote_fix: /\b(install|download|anydesk|teamviewer|remote|technician|press \d)\b|\bcall\b[^.!?]{0,40}(?:\d{3}|support|help ?desk|tech|agent|toll[- ]free|(?:this|our|the following) number|us (?:now|immediately|back|at|on))/i,
};
/** The message asks the reader to pay or send something (so a payment method is a request, not news). */
const ASKS_TO_PAY = /\b(send|pay|buy|purchase|transfer|move|deposit|wire|can you|could you|please|need you to|go to|withdraw|get (?:me|some|a|the))\b/i;

/** "We will never ask for your PIN" is a warning, not an ask. */
const NEGATED = /\b(never|not|n't|won't|don'?t|do not)\b/i;

/** Nano sometimes quotes only the time ("10 min") of "complete your KYC 10 min": the words just before it count too. */
function withLeadIn(text: string, quote: string): string {
  const i = text.toLowerCase().indexOf(quote.trim().toLowerCase());
  return i < 0 ? quote : text.slice(Math.max(0, i - 40), i + quote.trim().length);
}

/** Rules for Nano's quotes found on 40 written business notices (2026-11-24): it named "Bank of America" as
 *  impersonation, a delivered code ("Your Venmo code is 551 302") as asking for secrets, and a bill's "or call
 *  1-800-…" as a call to fix a problem. */
const ASKS = /\b(?:send|share|give|tell|confirm|verify|enter|provide|reply|read|update|submit|need|requires?|ask(?:s|ing)?|type|input|log ?in|sign ?in|fill|click)\b/i;
const CODE_DELIVERED = /\bcode\b[^.]{0,40}\bis\b[:\s]*\d|^\s*\d{3}[\s-]?\d{3}\b/i;
const FIX_PROBLEM = /\b(?:virus|hacked|infected|compromised|lock(?:ed)?|suspend\w*|block\w*|refund|cancel\w*|unauthori[sz]ed|(?:was|were)n'?t you|not you|did(?:n'?t| not) (?:make|authori[sz]e|request)|fraud\w*|error|problem|issue|install|remote|technician|kyc|expire\w*|deactivat\w*|disconnect\w*|cut off|overdue|unpaid|not (?:paid|updated?))\b/i;
const CARD_BACK = /\bnumber on the back of (?:your|the) card\b/i;

function modelSignHolds(text: string, id: string, quote: string): boolean {
  if (!quoteFound(text, quote)) return false;
  if (!EVIDENCE[id]?.test(quote) && !(id === "urgency" && EVIDENCE.urgency.test(withLeadIn(text, quote)))) return false;
  if (id === "asks_secrets" && (NEGATED.test(quote) || CODE_DELIVERED.test(quote) || !ASKS.test(withLeadIn(text, quote)))) return false;
  if (id === "remote_fix" && (CARD_BACK.test(quote) || !FIX_PROBLEM.test(text))) return false;
  if (id === "threat" && CARD_BACK.test(quote)) return false;
  if (id === "link" && onlyRealSites(quote, text)) return false;
  return id !== "odd_payment" || ASKS_TO_PAY.test(text);
}

/** A relative's "new number" or broken phone: how the "Hi Mum" scam starts. */
export const NEW_NUMBER = /\b(new (?:phone|number|cell)|lost my phone|(?:broke|dropped) my phone|my phone (?:broke|died|is broken)|friend'?s phone|spare phone|smashed my phone|my phones? (?:is |are )?(?:broken|smashed)|(?:brought|bought|have|took) (?:the|my) (?:wrong|old) card|(?:wrong|old) card (?:by mistake|with me)|left my (?:wallet|card|purse))\b/i;
/** The message is about money: a sum, or words for paying or sending it. */
export const MONEY_ASK = /[$£€]\s?\d|\b(money|cash|pay|bail|lawyer|fee|gift ?cards?|wire|transfer|loan|lend|bills?|rent)\b|\bsend (?:me|us) (?:about |around )?\d{2,}\b|\b(?:bsb|iban|sort code)\b/i;

/** Patterns code can find on its own. Deliberately narrow: each match must be a strong hint. */
const PATTERNS: Record<string, RegExp> = {
  urgency: /\b(urgent(?:ly)?|immediately|(?:call|contact|respond|reply|pay|update|verify|confirm|act|click|log ?in|sign ?in)\b[^.!?\n]{0,30}\bright (?:now|away)|within \d+ ?(?:hours?|minutes?|hrs?|mins?)|act now|as soon as possible|asap|final (?:notice|warning)|action required|last chance|before the offer ends|offer ends (?:today|tonight|soon)|expires? (?:today|tonight|soon)|(?:update|verify|confirm|restore|unlock|respond) (?:it |them )?(?:now|immediately|today))\b/i,
  secrecy: /\b(?:don'?t|do not|please don'?t) tell (?:mom|dad|anyone|anybody|my (?:mom|dad|parents)|your (?:family|bank|kids))\b|\bkeep (?:this|it) (?:between us|secret|quiet|confidential)\b/i,
  // Any of these count only when the message asks you to pay (ASKS_TO_PAY), so "I'll Venmo you" stays clear.
  odd_payment: /\b(safe account|(?:move|transfer) (?:all )?(?:your )?(?:money|funds|savings)|gift ?cards?|(?:google )?play cards?|apple cards?|itunes|steam cards?|prepaid (?:cards?|visa)|bitcoin|btc|crypto ?atm|bitcoin atm|usdt|wire (?:transfer|the money)|western union|moneygram|zelle|venmo|cash ?app|paypal)\b/i,
  // A web address with a path, a bare address on a TLD real companies rarely text from, a link shortener, or "click
  // here". Lookalike addresses with no path ("netflix-billing-help.com") are found by lookalikeHost below.
  // A bare "https://" is a link the message was cut off at (real reported texts often are).
  link: /\bhttps?:\/\/(?:\S+|(?=\s|$))|\b(?:the )?below link\b|\b(?:visit|follow|open|use|tap|click) (?:this|the|our) link\b|\blog ?in here\b|\b(?:confirm|verify|resolve the issue|claim it|pay) here\b|\b(?:www\.)?[a-z0-9-]+\.(?:com|net|org|info|top|xyz|co|io|link|vip|club|site|online|app|cc|support|help|live|services|center|today|win|click|biz)\/\S*|\b[a-z0-9-]+\.(?:info|top|xyz|link|vip|club|site|online|cc|icu|buzz|shop|support|help|live|services|center|today|win|click|biz|cfd|sbs|bond|rest|lol|mom)\b|\b(?:bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|is\.gd|rb\.gy|cutt\.ly|shorturl\.at|tiny\.cc)\/\S+|\b(?:click(?:ing)?|tap(?:ping)?) (?:here|below|(?:on )?(?:the |this )?link)\b|\b(?:at|via|on|using|through|from) the (?:link|url)\b|\bthe link below\b/i,
  // An ask for a secret, not a warning ("never share your code" stays clear).
  asks_secrets: /(?<!(?:never|not|n't)\s)\b(?:send|share|give|tell|confirm|verify|enter|provide|reply with|read|submit|submitting|type|paste|input|import|upload|validate|answer)\b[^.?!\n]{0,40}?\b(password|passcode|pin|one[- ]time code|verification code|security code|the code|social security|ssn|account number|routing number|card number|cvv|medicare (?:number|card)|member id|card (?:details|info(?:rmation)?)|bank(?:ing)? (?:details|info(?:rmation)?)|log ?in details|identity|date of birth|(?:\d|four|six)[- ]?digit (?:code|number|pin)|code (?:we|i) (?:just )?sent|(?:\d{2}[- ]word |secret |seed |recovery |backup |wallet )(?:recovery )?(?:phrase|words|seed|sheet)|seed phrase|recovery (?:phrase|words|sheet|key)|private keys?|backup codes?|2fa codes?|security (?:answers?|questions?)|username and password|\d{2} words)\b|\b(?:what is|what's|tell me) your (?:mother'?s maiden name|first pet|(?:online )?(?:banking )?(?:username|password|pin))\b|\bmother'?s maiden name\b(?=[^.!]*\?)|\bwith your (?:medicare|social security|ssn|bank account|credit card|debit card) (?:number|card)\b|\b(?:verify|update|confirm|re-?enter) (?:your )?(?:personal|account|billing|payment|banking|card) (?:information|info|details)\b/i,
  too_good: /\b(you(?:'ve| have)? won|(?:collect|claim) your (?:winnings|prize|reward|refund)|congratulations?\b[^.!]{0,80}\b(?:won|winner|selected|approved|credited|eligible|qualif\w*|prize|gift|cash|loan)|(?:is|has been|have been|was|were) selected for|loan (?:is |has been )?(?:approved|sanctioned)|millionaires?|check if you qualify|earn (?:an )?(?:extra|up ?to|upto)|(?:target|tgt)\b[^.]{0,30}\b(?:stop ?loss|sl)|donate\b[^.]{0,40}\bto you|(?:you(?:'ve| have)? been|you were|your number was) (?:chosen|selected)|free \$?\d[\d,]* (?:gift ?card|cash|reward)|\d+ ?% (?:daily|a day|per day|a week|weekly|a month|monthly|per month)|winner|prize|lottery|sweepstakes|guaranteed (?:returns?|profits?)|(?:returns?|profits?)[^.]{0,30}guaranteed|\d+ ?% (?:returns?|profits?|interest|gains?)|double your|risk[- ]free|unclaimed (?:refund|funds?)|you (?:qualify|are eligible|have been approved|are approved) for (?:a )?free|(?:qualifie?d?|eligible) for (?:a |an )?(?:discount\w*|grant|reward|cash|bonus)|redeem (?:your )?(?:reward )?points|no experience (?:needed|required|necessary)|(?:earn|make|paying|pays|income)\b[^.]{0,25}\$\d[\d,]*(?:\s?-\s?\$?\d[\d,]*)?\s?(?:\/\s?day|a day|per day|daily))\b|\bentitled to (?:an? |the |your )?(?:overdue |pending |tax )?(?:refund|compensation|rebate|reimbursement)|\b(?:nominated|chosen|shortlisted) to receive\b|\b(?:has|have|is) (?:a |an )?(?:pending |unclaimed )?refund of [£$€]?\s?\d|\bgranted you\b[^.]{0,40}\b(?:loan|grant|cash|bonus)|\bmicroloan/i,
  // Case-sensitive on purpose: "is this David?" names someone; "is this ok?" doesn't.
  stranger_chat: /\b(?:[Ww]rong (?:number|contact|person)|added the wrong|[Ss]orry to (?:bother|disturb)|[Ii]s this (?:still )?(?!(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December)\b)[A-Z][a-z]+\b(?:'s)?|[Ss]aw your (?:profile|photo|picture|post)|(?:like|love) to get to know you)/,
  move_app: /\b(whats ?app|wahts ?app|watsapp|telegram|wechat)\b/i,
  threat: /\b(arrest(?:ed)?|warrant|lawsuit|legal action|suspended|suspension|frozen|deactivated|disconnected|disconnection|shut off|trojan|virus|malware|infected|hacked)\b|\b(?:account|a\/c|acc|card|access|benefits?|license)\b[^.]{0,25}\b(?:locked|blocked|restricted|limited|on hold|stopped|terminated|revoked|disabled)\b|\bto avoid (?:\w+ ){0,2}(?:cancell?ation|suspension|penalt(?:y|ies)|(?:late )?fees?|charges|blacklist\w*|deactivation|disconnection|closure|being blocked|legal action)\b|\b(?:cannot|can ?not|could not|couldn'?t|unable to) be delivered\b|\breturned to (?:the )?sender\b|\b(?:unpaid|outstanding) (?:parcel|package|delivery|shipping|customs|postage|redelivery) (?:fee|charge|duty)s?\b|\b(?:package|parcel|shipment|delivery)\b[^.]{0,40}\b(?:on hold|(?:has been|was) stopped|held at)\b|\b(?:e-?kyc|k\.?\s?y\.?\s?c|kc'?y)\b[^.]{0,40}\b(?:expire\w*|pending|block\w*|suspend\w*|incomplete|not updated)\b|\bupdate (?:your )?(?:kyc|pan ?(?:card|no)?|aadhaa?r)\b|\b(?:will|could|may) be (?:fined|penali[sz]ed|prosecuted)\b|\b(?:incomplete|invalid|incorrect|wrong) (?:shipping |delivery )?address\b|\b(?:tolls?|ulez|congestion charge|parking (?:fine|charge|ticket)|e-?z ?pass|sunpass|fastrak|toll notice)\b[^.]{0,80}\b(?:overdue|unpaid|outstanding|insufficient funds|could not be processed|pay (?:the |your )?(?:charge|balance|fine|toll|manually)|penalt\w*)|\b(?:unpaid|overdue|outstanding) (?:tolls?|parking|ulez|toll (?:charge|balance))\b|\b(?:confirm|pay|settle)\b[^.]{0,25}\b(?:shipping|delivery|customs|redelivery|handling|release) fee\b/i,
  // Includes the refund-call trick ("renewed for $399 ... to cancel, call 1-866-...") and the fake fraud alert ("If this
  // wasn't you, call our fraud team at 1-888-..."): the FTC says to call the number on your card, never one in the message.
  remote_fix: /\b(anydesk|teamviewer|ultraviewer|remote access|remote desktop|tech(?:nical)? support (?:line|number|team)|call (?:this number|us) (?:now|immediately|right away)|call\b[^.]{0,40}\b(?:technicians?|tech support|support (?:agent|team|line)|help ?desk))\b|\b(?:cancel|dispute|refund|did not authori[sz]e|didn'?t authori[sz]e|(?:was not|wasn'?t) you|did(?: not|n'?t) (?:make|request|authori[sz]e))\b[^.]{0,60}\bcall\b[^.]{0,40}\b1?[-. (]*8(?:00|33|44|55|66|77|88)\b|\b(?:was not|wasn'?t) you\b[^.]{0,40}\bcall\b[^.]{0,40}\(?\b\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b|\bcall\b[^.]{0,40}\b1?[-. (]*8(?:00|33|44|55|66|77|88)\b[^.]{0,60}\b(?:verify|claim|avoid|resolve|restore|reactivate|unlock|fix|cancel)\b/i,
  // "Hi Mum, this is my new number ... can you send me £200": a relative's new number asking for money (MONEY_ASK below).
  impersonation: NEW_NUMBER,
};

export type ScamType = "investment" | "tech_support" | "grandparent" | "other" | "none";
/** Which practice scenario to suggest for each type. */
export const PRACTICE_FOR: Record<ScamType, string | null> = { investment: "wrong-number", tech_support: "phantom-hacker", grandparent: "grandchild", other: null, none: null };

export const checkSchema = {
  type: "object",
  properties: {
    text: { type: "string" },
    signs: { type: "array", items: { type: "object", properties: { id: { type: "string", enum: SIGN_IDS }, quote: { type: "string" } }, required: ["id", "quote"] } },
    scam_type: { type: "string", enum: ["investment", "tech_support", "grandparent", "other", "none"] },
  },
  required: ["text", "signs", "scam_type"],
} as const;

export function checkPrompt(message: string | null): string {
  return [
    `You help an older adult decide whether a message they received might be a scam.`,
    message === null ? `The message is in the attached screenshot. In "text", copy the message's words exactly as written.` : `In "text", copy the message below exactly.`,
    `In "signs", list each warning sign from this list that the message really shows, with "quote": the exact words from the message that show it.`,
    ...SIGNS.map((s) => `- ${s.id}: ${s.def}`),
    `Most messages are normal and show no sign: then "signs" is empty. Only list a sign if the message's own words clearly show it.`,
    `"scam_type": investment (crypto, trading, romance or wrong-number chats), tech_support (security alerts, bank, government or company impersonation), grandparent (a relative in trouble needing money), other, or none.`,
    ...(message === null ? [] : [``, `MESSAGE:`, message.slice(0, 4000)]),
  ].join("\n");
}

export interface Found { id: string; quote: string; by: "model" | "code" }
export interface CheckResult { text: string; found: Found[]; scamType: ScamType; level: "scam" | "careful" | "none" }

const norm = (s: string) => s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();

/** True when a quoted phrase really appears in the message (ignoring case, curly quotes and spacing). */
export function quoteFound(text: string, quote: string): boolean {
  const q = norm(quote ?? "").replace(/^["']|["']$/g, "");
  return q.length >= 3 && norm(text).includes(q);
}

/** Signs code finds by itself, each with the words that matched. */
/** Sites whose real address can't be faked by a scammer: a link to exactly these is not a warning sign by itself. */
const REAL_SITES = ["amazon.com", "amzn.to", "a.co", "usps.com", "ups.com", "fedex.com", "paypal.com", "chase.com", "bankofamerica.com", "wellsfargo.com",
  "apple.com", "google.com", "microsoft.com", "netflix.com", "walmart.com", "costco.com", "target.com"];
/** Pages anyone can publish on a real company's domain: a link there proves nothing. */
const USER_PAGES = /^(?:sites|docs|drive|forms|storage)\.google\.com$/;
/** "Xcel Energy: … xcelenergy.com/pay": the sender's own plain domain (no hyphen, a common ending). */
function senderDomain(text: string, host: string): boolean {
  const sender = /^\s*([A-Z][\w&' ]{2,30}?):/.exec(text)?.[1]?.toLowerCase().replace(/[^a-z0-9]/g, "");
  const m = /(?:^|\.)([a-z0-9]+)\.(?:com|org|net|us|edu)$/.exec(host);
  if (!sender || !m || m[1].length < 4) return false;
  return sender === m[1] || sender.startsWith(m[1]) || m[1].startsWith(sender);
}
const realHost = (text: string, host: string) => !USER_PAGES.test(host) &&
  (host.endsWith(".gov") || REAL_SITES.some((r) => host === r || host.endsWith("." + r)) || senderDomain(text, host));
const HOST = /\b(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?=[\/\s.,;:!?)]|$)/gi;

/** True when every web address in the text is a real company or government site (amazon.com, www.irs.gov). */
export function onlyRealSites(text: string, whole = text): boolean {
  const hosts = [...text.matchAll(HOST)].map((m) => m[1].toLowerCase().replace(/^www\./, ""));
  return hosts.length > 0 && hosts.every((h) => realHost(whole, h));
}

const CARE_CALL = /\b(?:call|contact|dial)\b[^.]{0,25}\b(?:customer care|customer service|care no|help ?line|support team|(?:electricity|billing|bank) office|us (?:immediately|urgently|now|right away))\b/i;
const ACCOUNT_PROBLEM = /\b(?:block\w*|expire\w*|suspend\w*|kyc|lock(?:ed)?|deactivat\w*|disconnect\w*|clos(?:ed|ure)|cut off|will be cut|(?:was|were) not you|wasn'?t you|did(?:n'?t| not) (?:request|make|authori[sz]e))\b/i;

export function codeSigns(text: string): Found[] {
  const out: Found[] = [];
  for (const [id, re] of Object.entries(PATTERNS)) {
    if (id === "odd_payment" && !ASKS_TO_PAY.test(text)) continue;
    // A relative's "new number" counts when they want money or to move to WhatsApp ("Hi Mum, message me on WhatsApp").
    if (id === "impersonation" && !MONEY_ASK.test(text) && !PATTERNS.move_app.test(text)) continue;
    if (id === "link" && onlyRealSites(text) && !/\b(?:click|tap)\b/i.test(text)) continue;
    const m = re.exec(text);
    // "We will never ask you to verify your identity" is a warning, not an ask.
    if (m && id === "asks_secrets" && NEGATED.test(sentenceBefore(text, m.index))) continue;
    if (m) out.push({ id, quote: m[0], by: "code" });
  }
  // "Your KYC has expired, call customer care": a call to fix an account problem (real reported texts, IMC'25).
  const care = CARE_CALL.exec(text);
  if (care && ACCOUNT_PROBLEM.test(text) && !out.some((f) => f.id === "remote_fix")) out.push({ id: "remote_fix", quote: care[0], by: "code" });
  if (!out.some((f) => f.id === "link")) {
    const host = lookalikeHost(text);
    if (host) out.push({ id: "link", quote: host, by: "code" });
  }
  return out;
}

/** The words of the sentence before position i. */
function sentenceBefore(text: string, i: number): string {
  return text.slice(0, i).split(/[.!?\n]/).pop() ?? "";
}

const BRAND_IN_HOST = /amazon|amzn|apple|icloud|paypal|netflix|usps|fedex|dhl|chase|wellsfargo|bankofamerica|bofa|citi|irs|ssa|medicare|microsoft|google|coinbase|walmart|costco|xfinity|verizon|tmobile|dmv|toll|ezpass|ezdrive|sunpass/;
const PHISH_WORD = /secure|security|verify|verification|login|signin|account|billing|help|support|update|refund|claim|reward|alert|service|track|redeliver|unlock|restore|confirm|prize|bonus/;
/** A web address made to look like a company's: a hyphenated name with a brand or a word like "secure" or "billing"
 *  in it ("netflix-billing-help.com", "appleid-verify-secure.com"). Real companies text from their plain domain. */
export function lookalikeHost(text: string): string | null {
  for (const m of text.matchAll(HOST)) {
    const host = m[1].toLowerCase().replace(/^www\./, "");
    if (realHost(text, host)) continue;
    const name = host.split(".").slice(0, -1).join(".");
    if (name.includes("-") && (BRAND_IN_HOST.test(name) || PHISH_WORD.test(name))) return m[1];
  }
  return null;
}

export const STRONG = new Set(["odd_payment", "asks_secrets", "secrecy", "remote_fix"]);

/** Zelle, Venmo, Cash App and PayPal are normal between people who know each other ("Zelle me for dinner"); gift
 *  cards, crypto, wires and cash by courier never are (FTC). A payment app alone is a weak sign ("be careful", then
 *  the questions), strong with a classic payment-app trick (send it to yourself, a refund, an overpayment), and no
 *  sign when settling up. Found by a judge (2026-11-24): a couch sale paid by Zelle was "likely a scam". */
const HARD_PAY = /\b(?:gift ?cards?|(?:google )?play cards?|apple cards?|itunes|steam cards?|bitcoin|btc|crypto\w*|usdt|wire|western union|moneygram|prepaid|safe account|atm|gold|coins?|(?:move|transfer) (?:all )?(?:your )?(?:money|funds|savings)|cash\b[^.!?]{0,25}\b(?:courier|driver|mail|envelope|box|pick ?up from you))\b/i;
const P2P_TRICK = /\b(?:to yourself|your own (?:account|number|name)|secure (?:your )?(?:funds|money|account)|revers\w*|refund\w*|overpa\w*|(?:send|pay|return) (?:it |the (?:rest|difference|extra) |(?:the )?\$?\d[\d,]* )?back|business account|upgrade (?:your|to (?:a|the)) (?:account|plan)|(?:limit|hold|block)\w* on your|(?:zelle|venmo|cash ?app) only|only (?:take|accept|do|use) (?:zelle|venmo|cash ?app)|(?:can'?t|cannot|won'?t|don'?t) (?:do|take|accept|use) paypal|no paypal|deposit\b[^.!?]{0,30}\b(?:holds?|reserves?|secures?))\b/i;
const SETTLE_UP = /\b(?:for|from) (?:the |last night'?s |our |my |your )?(?:dinner|lunch|breakfast|brunch|drinks?|groceries|pizza|coffee|tab|split|share|half)\b|\bsplit (?:it|the|this)\b|\b(?:my|your) (?:half|share)\b|\b(?:me|you) half\b|when you get a (?:chance|sec|minute)|\bpay(?:ing)? you back\b|\bi owe you\b|\bthanks? (?:you )?for (?:picking|getting|grabbing|covering|buying|dinner|lunch)\b/i;
export type PaymentWeight = "strong" | "weak" | "none";
export const paymentWeight = (text: string): PaymentWeight =>
  // A payment app from a relative's "new number" is the FTC's family-emergency scam: strong.
  HARD_PAY.test(text) || P2P_TRICK.test(text) || NEW_NUMBER.test(text) ? "strong" : SETTLE_UP.test(text) ? "none" : "weak";
/** A sign's weight in the verdict and the meter: 3 for a strong sign, 1 otherwise. */
export const isStrong = (f: Found, text: string): boolean => STRONG.has(f.id) && (f.id !== "odd_payment" || paymentWeight(text) === "strong");

/** Joins the model's answer with code's checks. The model's signs count only if their quote is in the message. */
export function decide(text: string, model: { signs?: { id: string; quote: string }[]; scam_type?: string } | null): CheckResult {
  const found = new Map<string, Found>();
  for (const s of model?.signs ?? []) {
    if (!SIGN_IDS.includes(s.id) || found.has(s.id)) continue;
    if (modelSignHolds(text, s.id, s.quote)) found.set(s.id, { id: s.id, quote: s.quote.trim(), by: "model" });
  }
  for (const f of codeSigns(text)) if (!found.has(f.id)) found.set(f.id, f);
  // Every real business text names its company, so Nano's "impersonation" alone is not a warning sign.
  if (found.size === 1 && found.get("impersonation")?.by === "model") found.clear();
  if (found.has("odd_payment") && paymentWeight(text) === "none") found.delete("odd_payment");
  const list = [...found.values()].sort((a, b) => SIGN_IDS.indexOf(a.id) - SIGN_IDS.indexOf(b.id));
  const strong = list.some((f) => isStrong(f, text));
  const level = list.length >= 2 || strong ? "scam" : list.length === 1 ? "careful" : "none";
  const st = (model?.scam_type ?? "") as ScamType;
  const scamType: ScamType = level === "none" ? "none" : st in PRACTICE_FOR && st !== "none" ? st : guessType(list, text);
  return { text, found: list, scamType, level };
}

function guessType(found: Found[], text: string): ScamType {
  const ids = new Set(found.map((f) => f.id));
  if (ids.has("impersonation") && NEW_NUMBER.test(text)) return "grandparent";
  if (ids.has("stranger_chat") || ids.has("move_app")) return "investment";
  // A free brace "from Medicare" with a number to call is an impersonation, even though the offer is too good.
  if (ids.has("remote_fix") || ids.has("impersonation") || ids.has("threat")) return "tech_support";
  if (ids.has("too_good")) return "investment";
  if (ids.has("secrecy")) return "grandparent";
  return "other";
}
