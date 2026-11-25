// "Report it": turns a checked message into the details a fraud report asks for, so reporting takes minutes.
// Plain code only: every detail is copied from the message itself, it works without Gemini Nano, and nothing is sent.
import type { CheckResult } from "./check";

export type Channel = "text" | "email" | "chat" | "call";
export const CHANNEL_LABEL: Record<Channel, string> = { text: "a text message", email: "an email", chat: "a message on social media or a chat app", call: "a phone call" };

export interface ReportDraft {
  contacts: string[]; // phone numbers, emails, web addresses, payment handles: exactly as written in the message
  claimed: string | null; // who they said they were
  asks: string[]; // what they wanted, in plain words
  payment: string | null; // how they wanted to be paid
  amount: string | null;
}

const PHONE = /(?:\+?1[-. ]?)?\(?\b\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b/g;
const EMAIL = /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g;
const WEB = /\b(?:https?:\/\/)?(?:[a-z0-9-]+\.)+(?:com|net|org|info|top|xyz|co|io|link|vip|club|site|online|app|cc|icu|buzz|shop|me|gov|us)(?:\/[^\s,;)]*)?/gi;
const HANDLE = /(?:^|\s)(\$[A-Za-z][\w-]{2,}|@[A-Za-z][\w.]{2,})\b/g;
const WEB_ONE = new RegExp(`^${WEB.source}$`, "i");
const EMAIL_ONE = /@/;
const AMOUNT = /\$\s?\d[\d,]*(?:\.\d{2})?/;

/** A brand named only as the way to pay is not who they claimed to be: "send it through Zelle", "buy Google Play
 *  cards". A payment app counts when the message speaks for it: "Zelle: …", "Zelle support", "your Zelle account is…". */
const PAY_BRANDS = new Set(["PayPal", "Venmo", "Cash App", "Zelle", "Coinbase"]);
function claimsToBe(text: string, m: RegExpExecArray, name: string): boolean {
  if (/^\s*(?:gift ?cards?|play (?:store )?cards?|(?:gift |play )?cards?\b|gift\b)/i.test(text.slice(m.index + m[0].length, m.index + m[0].length + 20))) return false;
  if (!PAY_BRANDS.has(name)) return true;
  const n = name.replace(/ /g, "\\s+");
  return new RegExp(String.raw`^\W*${n}\s*:|\b(?:from|this is|contact|call)\s+${n}\b|\b${n}\s+(?:support|team|security|account|alert|notice|department|fraud|customer|services?|help|payment (?:review|team))\b`, "i").test(text);
}

// Ordered: the first match names who they claimed to be. Family words mean "a relative".
const BRANDS = ["Bank of America", "Wells Fargo", "Chase", "Citibank", "Capital One", "Bank of the West", "Discover", "Amazon", "Apple",
  "iCloud", "Microsoft", "Windows Defender", "Google", "PayPal", "Venmo", "Cash App", "Zelle", "Coinbase", "Netflix", "USPS", "FedEx", "UPS",
  "Walmart", "Costco", "Norton", "McAfee", "Geek Squad", "HP", "Facebook", "Meta", "Publishers Clearing House"];
const CLAIMS: [RegExp, string][] = [
  [/\b(?:grand(?:ma|pa|mother|father|son|daughter|child)|nana|mom|dad)\b|\bit'?s me\b/i, "a family member"],
  [/\bsocial security\b|\bSSA\b/i, "the Social Security Administration"],
  [/\bIRS\b|\btreasury\b/i, "the IRS or the Treasury"],
  [/\bmedicare\b/i, "Medicare"],
  [/\b(?:sheriff|police|officer)\b/i, "the police"],
  [/\bDMV\b/i, "the DMV"],
  // A toll bill, not "our toll-free number".
  [/\b(?:unpaid|outstanding) tolls?\b|\btoll (?:balance|services?|bill|charges?|road|authority)\b|\be-?z ?pass\b|\bsunpass\b|\bfastrak\b/i, "a toll road company"],
  // Longest names first, so "Bank of America" wins over "America" and "Windows Defender" over "Windows".
  ...[...BRANDS].sort((a, b) => b.length - a.length).map((b): [RegExp, string] => [new RegExp(`\\b${b.replace(/ /g, "\\s+")}\\b`), b]), // case-sensitive: "Chase" the bank, not "chase" the verb
  [/\b(?:bank|fraud (?:team|department)|security team|support)\b/i, "a bank or a company's support team"],
];

const PAYMENTS: [RegExp, string][] = [
  [/\b(?:google )?play cards?\b|\bgoogle play\b/i, "Google Play gift cards"],
  [/\bapple (?:gift )?cards?\b|\bitunes\b/i, "Apple gift cards"],
  [/\bgift ?cards?\b/i, "gift cards"],
  [/\bbitcoin atm|crypto ?atm\b/i, "a Bitcoin ATM"],
  [/\bbitcoin|btc|crypto\w*|usdt\b/i, "cryptocurrency"],
  [/\bzelle\b/i, "Zelle"], [/\bvenmo\b/i, "Venmo"], [/\bcash ?app\b/i, "Cash App"], [/\bpaypal\b/i, "PayPal"],
  [/\bwestern union\b/i, "Western Union"], [/\bmoneygram\b/i, "MoneyGram"], [/\bwire\b/i, "a wire transfer"],
  [/\bsafe account\b/i, "moving money to a \"safe account\""], [/\bprepaid (?:card|visa)\b/i, "a prepaid card"],
  [/\bcash\b/i, "cash"],
];

const ASK_FOR: Record<string, string> = {
  odd_payment: "send money",
  asks_secrets: "give a password, code or account number",
  link: "open a link",
  remote_fix: "call a number or let someone onto my computer",
  move_app: "move the conversation to another app",
  secrecy: "keep it secret",
};

const uniq = (xs: string[]) => [...new Set(xs.map((x) => x.trim().replace(/[.,;:!?]+$/, "")).filter(Boolean))];

export function draftReport(text: string, r: CheckResult): ReportDraft {
  const contacts = uniq([
    ...(text.match(PHONE) ?? []),
    ...(text.match(EMAIL) ?? []),
    ...(text.replace(EMAIL, " ").match(WEB) ?? []).filter((w) => /[a-z]/i.test(w.split(".")[0])),
    ...[...text.matchAll(HANDLE)].map((m) => m[1]),
  ]);
  let claimed: string | null = null;
  for (const [re, name] of CLAIMS) {
    const m = re.exec(text);
    if (m && claimsToBe(text, m, name)) { claimed = name; break; }
  }
  const payment = PAYMENTS.find(([re]) => re.test(text))?.[1] ?? null;
  const ids = new Set(r.found.map((f) => f.id));
  // A web address in the message is an ask to open it, even when the checker didn't list the link as a sign.
  if (contacts.some((c) => WEB_ONE.test(c) && !EMAIL_ONE.test(c))) ids.add("link");
  const asks = [...Object.keys(ASK_FOR)].filter((id) => ids.has(id)).map((id) => ASK_FOR[id]);
  return { contacts, claimed, asks, payment: ids.has("odd_payment") ? payment : null, amount: AMOUNT.exec(text)?.[0].replace(/\s/g, "") ?? null };
}

/** A plain description for the "tell us what happened" box. The person reviews it, and says whether they lost anything.
 *  `told` holds what their answers to the follow-up questions add ("It did not come from the number I have saved"). */
export function reportText(d: ReportDraft, channel: Channel, lost: boolean, when = new Date(), told: string[] = []): string {
  const day = when.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  const from = d.claimed ? `someone claiming to be ${d.claimed}` : "someone I don't know";
  const lines = [`On ${day} I received ${CHANNEL_LABEL[channel]} from ${from}${d.contacts.length ? ` (${d.contacts.join(", ")})` : ""}.`];
  if (d.asks.length) lines.push(`They asked me to ${listJoin(d.asks)}.`);
  if (d.payment || d.amount) lines.push(`They wanted${d.amount ? ` ${d.amount}` : " money"}${d.payment ? ` by ${d.payment}` : ""}.`);
  lines.push(...told);
  lines.push(lost ? "I sent money or gave them information. [Add how much, how, when, and to whom.]" : "I did not send money or give them any information.");
  return lines.join(" ");
}

function listJoin(xs: string[]): string {
  return xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/** The FTC's "What To Do if You Were Scammed" page (consumer.ftc.gov, June 2026), step by step for each way of paying. */
export const FTC_SCAMMED = "https://consumer.ftc.gov/articles/what-do-if-you-were-scammed";
const RECOVER: [RegExp, string][] = [
  [/zelle|bank transfer|safe account/i, "Zelle or a bank transfer: report it to your bank or credit union right away, and ask them to reverse the payment and refund your money."],
  [/venmo|cash app|paypal/i, "A payment app: report it to the app right away, and ask them to reverse the payment and refund your money."],
  [/western union|moneygram|wire/i, "A wire transfer: report it to the wire transfer company right away, tell them a scammer tricked you, and ask for a refund."],
  [/gift card/i, "Gift cards: call the gift card company on the number on the back of the card. Tell them a scammer tricked you into giving the card number and PIN, ask for a refund, and keep the card and receipt."],
  [/bitcoin|crypto/i, "Cryptocurrency: contact the exchange or ATM operator right away, tell them it was fraud, and ask them to reverse it."],
  [/^cash$/i, "Cash by mail: call the U.S. Postal Inspection Service at 1-877-876-2455 right away."],
];

/** What to do now if they already paid or shared something: the matching FTC steps, then the general ones. */
export function recoverySteps(d: ReportDraft): string[] {
  const steps = RECOVER.filter(([re]) => d.payment && re.test(d.payment)).map(([, s]) => s);
  if (!steps.length) steps.push("If you paid: contact the bank, app or company you paid through right away, and ask them to reverse the payment.");
  steps.push("If you gave your Social Security number: go to IdentityTheft.gov for a recovery plan.");
  steps.push("If you gave a password: change it, and turn on two-factor authentication.");
  if (d.asks.some((a) => a.includes("computer"))) steps.push("If you let someone onto your computer: update your security software, run a scan, and change your passwords.");
  return steps;
}
