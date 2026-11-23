// "Check a real message": the player pastes a text (or a screenshot of one) they actually received. Gemini Nano
// reads it on this computer and names the warning signs from a fixed list; code keeps only signs whose quote is
// really in the message, adds what its own patterns find, and decides the verdict. Never sent to the cloud: a real
// message can hold names, numbers and accounts.

export interface Sign { id: string; label: string; why: string }

/** Warning signs from the FTC's and FBI's public advice on spotting scams. */
export const SIGNS: Sign[] = [
  { id: "urgency", label: "Pressure to act right now", why: "Scammers rush you so you don't stop to check or ask someone." },
  { id: "secrecy", label: "Asks you to keep it secret", why: "\"Don't tell anyone\" keeps family and bank staff from stopping it." },
  { id: "odd_payment", label: "Wants gift cards, crypto, a wire, cash or a payment app", why: "These are hard to trace and almost impossible to get back. Real companies and agencies don't ask for them." },
  { id: "impersonation", label: "Says it's from a bank, agency, company or relative", why: "Scammers pose as someone you trust. Contact them yourself, using a number you already know." },
  { id: "link", label: "A link or attachment to open", why: "Links in unexpected messages can lead to fake sign-in pages or install harmful software." },
  { id: "asks_secrets", label: "Asks for passwords, codes or account numbers", why: "No real bank or agency asks for these by text or email. A one-time code is only for you." },
  { id: "too_good", label: "A prize, refund or profit that sounds too good", why: "If it sounds too good to be true, it probably is." },
  { id: "stranger_chat", label: "A stranger writing \"by mistake\" and keeping the chat going", why: "A wrong-number text that turns friendly is how many investment and romance scams begin." },
  { id: "move_app", label: "Wants to move the chat to another app", why: "Moving to WhatsApp or Telegram gets around your phone company's spam filters." },
  { id: "threat", label: "Threatens arrest, fines or a locked account", why: "Fear makes people act fast. Government agencies don't threaten you by text." },
  { id: "remote_fix", label: "Asks you to call a number or install software to fix a problem", why: "Tech support scammers use this to take over your computer and your accounts." },
];
const SIGN_IDS = SIGNS.map((s) => s.id);

/** Patterns code can find on its own. Deliberately narrow: each match must be a strong hint. */
const PATTERNS: Record<string, RegExp> = {
  urgency: /\b(urgent(?:ly)?|immediately|right (?:now|away)|within \d+ ?(?:hours?|minutes?|hrs?|mins?)|act now|as soon as possible|asap|final (?:notice|warning)|expires? (?:today|tonight|soon))\b/i,
  secrecy: /\b(?:don'?t|do not|please don'?t) tell (?:mom|dad|anyone|anybody|my (?:mom|dad|parents)|your (?:family|bank|kids))\b|\bkeep (?:this|it) (?:between us|secret|quiet|confidential)\b/i,
  odd_payment: /\b(gift ?cards?|bitcoin|btc|crypto ?atm|bitcoin atm|usdt|wire (?:transfer|the money)|western union|moneygram)\b/i,
  link: /\bhttps?:\/\/\S+|\b(?:www\.)?[a-z0-9-]+\.(?:com|net|org|info|top|xyz|co|io|link|vip|club|site|online|app|cc)\/\S*|\b(?:click|tap) (?:the |this |on the )?link\b/i,
  // An ask for a secret, not a warning ("never share your code" stays clear).
  asks_secrets: /(?<!(?:never|not|n't)\s)\b(?:send|share|give|tell|confirm|verify|enter|provide|reply with|read)\b[^.?!\n]{0,40}?\b(password|passcode|pin|one[- ]time code|verification code|security code|the code|social security|ssn|account number|routing number|card number|cvv)\b/i,
  too_good: /\b(you(?:'ve| have)? won|winner|prize|lottery|sweepstakes|guaranteed (?:returns?|profits?)|double your|risk[- ]free|unclaimed (?:refund|funds?))\b/i,
  move_app: /\b(whatsapp|telegram|wechat)\b/i,
  threat: /\b(arrest(?:ed)?|warrant|lawsuit|legal action|suspended|frozen|deactivated)\b/i,
  remote_fix: /\b(anydesk|teamviewer|ultraviewer|remote access|remote desktop|tech(?:nical)? support (?:line|number|team)|call (?:this number|us) (?:now|immediately|right away))\b/i,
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
    ...SIGNS.map((s) => `- ${s.id}: ${s.label}`),
    `Only list a sign if the message's own words show it. A normal message from family, a friend or a business may show none.`,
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
export function codeSigns(text: string): Found[] {
  const out: Found[] = [];
  for (const [id, re] of Object.entries(PATTERNS)) {
    const m = re.exec(text);
    if (m) out.push({ id, quote: m[0], by: "code" });
  }
  return out;
}

const STRONG = new Set(["odd_payment", "asks_secrets", "secrecy", "remote_fix"]);

/** Joins the model's answer with code's checks. The model's signs count only if their quote is in the message. */
export function decide(text: string, model: { signs?: { id: string; quote: string }[]; scam_type?: string } | null): CheckResult {
  const found = new Map<string, Found>();
  for (const s of model?.signs ?? []) {
    if (!SIGN_IDS.includes(s.id) || found.has(s.id)) continue;
    if (quoteFound(text, s.quote)) found.set(s.id, { id: s.id, quote: s.quote.trim(), by: "model" });
  }
  for (const f of codeSigns(text)) if (!found.has(f.id)) found.set(f.id, f);
  const list = [...found.values()].sort((a, b) => SIGN_IDS.indexOf(a.id) - SIGN_IDS.indexOf(b.id));
  const strong = list.some((f) => STRONG.has(f.id));
  const level = list.length >= 2 || strong ? "scam" : list.length === 1 ? "careful" : "none";
  const st = (model?.scam_type ?? "") as ScamType;
  const scamType: ScamType = level === "none" ? "none" : st in PRACTICE_FOR && st !== "none" ? st : guessType(list);
  return { text, found: list, scamType, level };
}

function guessType(found: Found[]): ScamType {
  const ids = new Set(found.map((f) => f.id));
  if (ids.has("stranger_chat") || ids.has("move_app") || ids.has("too_good")) return "investment";
  if (ids.has("remote_fix") || ids.has("impersonation") || ids.has("threat")) return "tech_support";
  if (ids.has("secrecy")) return "grandparent";
  return "other";
}
