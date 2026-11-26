// How likely a checked message is a scam, and the follow-up questions that tell more. A message alone can't show who
// sent it, whether you were expecting it, or what they asked for earlier; the person who got it knows. Code picks up
// to three yes/no questions that fit the message from a fixed list based on the FTC's and FBI's advice. No model is
// involved, so it works the same without Gemini Nano, and the answers stay on this computer.
//
// An answer can only add to the score, never take away: scammers are good at seeming expected ("your order",
// "it's me, Grandma"), so no answer makes a message look safer. A clear scam gets its answer at once, with no questions.
import { NEW_NUMBER, isStrong, type CheckResult, type ScamType } from "./check";

export type Reply = "yes" | "no" | "unsure";
export interface Effect {
  points: number;
  note: string;
  /** For the fraud report, in the first person: what this answer tells the FTC. */
  report?: string;
}
export interface Question {
  id: string;
  ask: string;
  answers: Record<Reply, Effect>;
  /** Asked only when the earlier answers allow it. */
  when?: (a: Partial<Record<string, Reply>>) => boolean;
  /** Not asked when the message already shows the answer. */
  shown?: (r: CheckResult) => boolean;
}
export type Context = "code" | "job" | "prize" | "relative" | "stranger" | "company" | "general";

/** Four steps, worded for the reader. Not a measured probability: the score counts warning signs. */
export const LEVELS = [
  // Neutral, not a green tick: "no signs" isn't "safe" (an independent audit, 2026-11-26). Bait misses about 3 in 10 real scams.
  { title: "No signs detected. Verify before acting", short: "None found", cls: "lvl-none", icon: "?" },
  { title: "Could be a scam. Be careful", short: "Possible", cls: "lvl-careful", icon: "⚠️" },
  { title: "Likely a scam", short: "Likely", cls: "lvl-scam", icon: "⛔" },
  { title: "Very likely a scam", short: "Very likely", cls: "lvl-scam", icon: "⛔" },
] as const;
export type Level = 0 | 1 | 2 | 3;
/** Score at which a message is "very likely" a scam: two strong signs, or a strong one and another. */
export const SURE = 4;
export const MAX_QUESTIONS = 3;

/** A strong sign (paying by gift card or crypto, asking for a code, secrecy, a number to call) counts 3, others 1.
 *  So the steps match the checker's verdicts: 0 = no sign, 1 = "be careful", 2 or more = "looks like a scam". */
export function messageScore(r: CheckResult): number {
  return r.found.reduce((n, f) => n + (isStrong(f, r.text) ? 3 : 1), 0);
}
export function levelOf(score: number): Level {
  return score >= SURE ? 3 : score >= 2 ? 2 : score >= 1 ? 1 : 0;
}

const has = (r: CheckResult, id: string) => r.found.some((f) => f.id === id);
const GIVES_CODE = /\b(?:code|passcode|otp|pin)\b/i, DIGITS = /\b\d{4,8}\b|\b\d{3}[- ]\d{3}\b/;
const RELATIVE = /\b(grand(?:ma|pa|mother|father|son|daughter|child|kid)|granny|nana|nanna|gran|mom|mum|mommy|mama|dad|daddy|auntie|it'?s me|new (?:phone|number|cell)|lost my phone|(?:broke|dropped) my phone|my phone (?:broke|died|is broken))\b/i;
const STRANGER = /\b(?:wrong (?:number|person|contact)|we met|nice to meet|by mistake|accidentally sent|your profile)\b/i;
const INVESTING = /\b(invest\w*|crypto\w*|bitcoin|trading|forex|returns?|profits?|mining pool)\b/i;
const JOB = /\b(hiring|job|recruit\w*|work from home|remote (?:work|position|role)|part[- ]time|earn \$?\d[\d,]* (?:a|per) (?:day|hour|week))\b/i;
const PRIZE = /\b(won|winner|prize|lottery|sweepstakes|giveaway|drawn|drawing|chosen|selected|grant|free \$?\d[\d,]* gift ?card|reward)\b/i;
const COMPANY = /\b(bank|account|card ending|debit card|credit card|irs|social security|ssa|medicare|usps|ups|fedex|dhl|amazon|paypal|coinbase|apple|microsoft|netflix|norton|mcafee|geek squad|toll|e-?z ?pass|dmv|court|package|parcel|delivery|order|subscription|membership|warranty|invoice|billing|refund|charge|purchase|payment|police|sheriff|government|federal)\b/i;
const MONEY_ASKED = /\$\s?\d|\b(money|cash|pay|bail|lawyer|fee|gift ?cards?|wire|send)\b/i;
const OFFICIAL = /\b(bank|fraud|irs|social security|ssa|medicare|government|federal|police|sheriff|ftc|fbi|account)\b/i;

/** Which kind of message this is, for choosing questions. The first that fits wins. */
export function contextOf(r: CheckResult): Context {
  const t = r.text;
  if (GIVES_CODE.test(t) && DIGITS.test(t) && !has(r, "asks_secrets")) return "code";
  if (JOB.test(t)) return "job";
  // The checker files a prize under "investment" (it's too good to be true), so a prize is judged by its own words.
  const investment = has(r, "stranger_chat") || STRANGER.test(t) || INVESTING.test(t);
  if (!investment && PRIZE.test(t)) return "prize";
  // Nano's "grandparent" type alone isn't enough: a stranger's "I sent you $500 by mistake" isn't from a relative.
  if (!investment && RELATIVE.test(t)) return "relative";
  if (investment || r.scamType === "investment" || has(r, "move_app")) return "stranger";
  if (r.scamType === "tech_support" || has(r, "impersonation") || COMPANY.test(t)) return "company";
  return "general";
}

const SECRET: Question = {
  id: "keep_secret", ask: "Did they ask you to keep it from your family or your bank?", shown: (r) => has(r, "secrecy"),
  answers: {
    yes: { points: 3, note: "Asking you to keep it quiet is how scammers stop the people who would warn you. Tell someone you trust.", report: "They asked me to keep it from my family or my bank." },
    no: { points: 0, note: "Good. If they ever ask you to keep it secret, that's a warning sign." },
    unsure: { points: 0, note: "If they ever ask you to keep it secret, that's a warning sign." },
  },
};
const PAY: Question = {
  id: "asks_pay", ask: "Have they asked you to pay with gift cards, crypto, cash, a wire or an app like Zelle?", shown: (r) => has(r, "odd_payment"),
  answers: {
    yes: { points: 3, note: "Real companies and agencies don't ask for these. Money sent this way is almost impossible to get back.", report: "They asked me to pay with gift cards, crypto, cash, a wire or a payment app." },
    no: { points: 0, note: "Good. If they do ask, don't pay: check with someone you trust first." },
    unsure: { points: 0, note: "If they ask for gift cards, crypto, cash or a wire, it's a scam." },
  },
};
const MOVE_APP: Question = {
  id: "move_app", ask: "Have they asked you to keep chatting on WhatsApp, Telegram or another app?", shown: (r) => has(r, "move_app"),
  answers: {
    yes: { points: 2, note: "Moving the chat gets around your phone company's spam filters.", report: "They asked me to move the conversation to another app." },
    no: { points: 0, note: "If they ask, that's a warning sign." },
    unsure: { points: 0, note: "If they ask to move to another app, that's a warning sign." },
  },
};

export const QUESTIONS: Record<Context, Question[]> = {
  job: [
    { id: "applied", ask: "Did you apply for this job yourself?", answers: {
      yes: { points: 0, note: "Even so, look the company up yourself and contact it through its own website." },
      no: { points: 2, note: "Job offers you never applied for, by text, are a common scam.", report: "I never applied for this job." },
      unsure: { points: 1, note: "Look the company up yourself and contact it through its own website." } } },
    { id: "job_pay", ask: "Have they asked you to pay for training or equipment, or to deposit a check and send part of it back?", answers: {
      yes: { points: 4, note: "Real employers never ask you to pay to work or to send money back. A check like that bounces later, and the bank takes the money back from you.", report: "They asked me to pay for training or equipment, or to send back part of a check." },
      no: { points: 0, note: "Good. If they ever ask, it's a scam." },
      unsure: { points: 0, note: "If they ask you to pay, or to send back part of a check, it's a scam." } } },
    MOVE_APP,
  ],
  prize: [
    { id: "entered", ask: "Did you enter a contest, drawing or sweepstakes with them?", answers: {
      yes: { points: 0, note: "Even so, check on the company's own website, not with the link in the message." },
      no: { points: 2, note: "You can't win a contest you never entered.", report: "I never entered a contest with them." },
      unsure: { points: 1, note: "Check on the company's own website, not with the link in the message." } } },
    { id: "pay_to_claim", ask: "Have they asked you to pay a fee, taxes or shipping to get it?", answers: {
      yes: { points: 4, note: "Real prizes never make you pay to collect them. That's always a scam.", report: "They asked me to pay a fee, taxes or shipping to get a prize." },
      no: { points: 0, note: "Good. If they ask you to pay anything to collect it, it's a scam." },
      unsure: { points: 0, note: "If they ask you to pay anything to collect it, it's a scam." } } },
  ],
  code: [
    { id: "asked_code", ask: "Did you just ask for this code yourself, for example while signing in?", answers: {
      yes: { points: 0, note: "Then it's meant for you alone. Never read it out or send it to anyone, even someone who says they're from the company." },
      no: { points: 2, note: "Someone may be trying to get into your account. Don't share the code, and change that account's password in the company's own app or website.", report: "I did not ask for this code." },
      unsure: { points: 1, note: "If you didn't ask for it, someone may be trying to get into your account. Don't share it." } } },
    { id: "wants_code", ask: "Has anyone called, texted or emailed asking you to tell them this code?", answers: {
      yes: { points: 4, note: "That's a scam. No real company asks you for a code it sent you. Don't share it.", report: "Someone asked me to tell them the code." },
      no: { points: 0, note: "Good. If anyone asks you for it, that's a scam." },
      unsure: { points: 0, note: "If anyone asks you for it, that's a scam." } } },
  ],
  relative: [
    { id: "usual_number", ask: "Did it come from the number you already have saved for them?", answers: {
      yes: { points: 0, note: "That's a good sign, but numbers can be faked. If they ask for money, call them on that number and hear their voice first." },
      no: { points: 3, note: "Scammers often say they have a new number or lost their phone. Call your relative on the number you already have.", report: "It did not come from the number I have saved for my family member." },
      unsure: { points: 1, note: "Look in your contacts. If it isn't the number saved for them, call them on the saved one." } } },
    { id: "wants_money", ask: "Have they asked you for money, or to buy or send something?", when: (a) => a.usual_number !== "yes", shown: (r) => has(r, "odd_payment") || MONEY_ASKED.test(r.text), answers: {
      yes: { points: 3, note: "A relative who suddenly needs money by text is the most common sign of the grandparent and \"Hi Mom\" scams. Call them or another family member first.", report: "They asked me for money, or to buy or send something." },
      no: { points: 0, note: "Good. If they do ask for money, call them on the number you already have first." },
      unsure: { points: 0, note: "If they ask for money, call them on the number you already have first." } } },
    SECRET,
  ],
  stranger: [
    { id: "know_them", ask: "Do you know this person in real life, not only by text or online?", answers: {
      yes: { points: 0, note: "Good. Still, if they bring up money or an investment, talk to someone you trust first." },
      no: { points: 1, note: "Many romance and investment scams start with a friendly stranger who wrote \"by mistake\".", report: "I don't know this person in real life." },
      unsure: { points: 1, note: "Many romance and investment scams start with a friendly stranger who wrote \"by mistake\"." } } },
    { id: "money_talk", ask: "Have they talked about investing, crypto, or a way to make money?", shown: (r) => has(r, "too_good") && has(r, "odd_payment"), answers: {
      yes: { points: 3, note: "A new friend with a sure way to make money is how investment scams work. The profits they show you are fake.", report: "They talked about investing, crypto or a way to make money." },
      no: { points: 0, note: "If they ever do, stop there: that's how these scams turn." },
      unsure: { points: 0, note: "If they ever bring up investing or crypto, stop there: that's how these scams turn." } } },
    PAY,
    MOVE_APP,
  ],
  company: [
    { id: "expected", ask: "Were you expecting this? For example an order you made, a toll road you drove on, or a charge you know about.", answers: {
      yes: { points: 0, note: "Even so, check it yourself in the company's own app or website, not with the link or number in the message." },
      no: { points: 2, note: "Messages about orders, tolls or charges you know nothing about are a common trick to make you click or call.", report: "I wasn't expecting it." },
      unsure: { points: 1, note: "When you're not sure, check in the company's own app or website, or call the number on your card." } } },
    { id: "screen", ask: "Has anyone asked you to install an app, or to let them see or control your screen?", answers: {
      yes: { points: 4, note: "That's how tech-support scammers take over computers and bank accounts. Real companies don't ask this. Don't install anything.", report: "They asked me to install an app or to let them see or control my screen." },
      no: { points: 0, note: "Good. If anyone asks, hang up." },
      unsure: { points: 0, note: "If anyone asks to see or control your screen, hang up." } } },
    { id: "move_money", ask: "Has anyone told you to move your money, or to buy gold, to keep it safe?", shown: (r) => !OFFICIAL.test(r.text), answers: {
      yes: { points: 4, note: "No real bank or government agency asks you to move your money to protect it. That's always a scam.", report: "They told me to move my money or buy gold to keep it safe." },
      no: { points: 0, note: "Good. If anyone does, it's a scam." },
      unsure: { points: 0, note: "If anyone tells you to move your money to keep it safe, it's a scam." } } },
  ],
  general: [
    { id: "know_sender", ask: "Do you know who sent this?", answers: {
      yes: { points: 0, note: "Good. If it asks for anything unusual, check with them using a number you already know." },
      no: { points: 1, note: "Messages from people you don't know deserve extra care.", report: "I don't know who sent it." },
      unsure: { points: 1, note: "Messages from people you don't know deserve extra care." } } },
    PAY,
    SECRET,
  ],
};

/** The questions this message gets, in order: its own kind first, then general ones to make up the number. A code
 *  message gets only its own two: "have they asked you to pay" makes no sense for a code. */
export function candidates(r: CheckResult): Question[] {
  const ctx = contextOf(r);
  const list = [...QUESTIONS[ctx], ...(ctx === "code" ? [] : QUESTIONS.general.filter((q) => q.id !== "know_sender" || ctx === "general"))];
  const seen = new Set<string>();
  return list.filter((q) => !seen.has(q.id) && seen.add(q.id) && !q.shown?.(r));
}

/** Questions are offered unless the message alone is already a clear scam. */
export const asksQuestions = (r: CheckResult) => messageScore(r) < SURE;

/** Whether to start asking at once. A message with no warning sign gets questions only on request, except an
 *  unasked-for code and a relative's "new number", which is how the "Hi Mom" scam starts. */
export function asksAtOnce(r: CheckResult): boolean {
  if (!asksQuestions(r)) return false;
  if (r.level !== "none") return true;
  const ctx = contextOf(r);
  return ctx === "code" || (ctx === "relative" && NEW_NUMBER.test(r.text));
}

/** The next question to ask, or null when done: three asked, the answer is already clear, or none fits. */
export function nextQuestion(r: CheckResult, answers: Partial<Record<string, Reply>>): Question | null {
  const asked = Object.keys(answers).length;
  if (asked >= MAX_QUESTIONS || totalScore(r, answers) >= SURE) return null;
  return candidates(r).find((q) => !(q.id in answers) && (q.when?.(answers) ?? true)) ?? null;
}

export function totalScore(r: CheckResult, answers: Partial<Record<string, Reply>>): number {
  const all = Object.values(QUESTIONS).flat();
  return messageScore(r) + Object.entries(answers).reduce((n, [id, a]) => n + (a ? all.find((q) => q.id === id)?.answers[a].points ?? 0 : 0), 0);
}

/** What the answers add to a fraud report, in the order they were asked. */
export function answerFacts(answers: Partial<Record<string, Reply>>): string[] {
  const all = Object.values(QUESTIONS).flat();
  return Object.entries(answers).flatMap(([id, a]) => {
    const line = a ? all.find((q) => q.id === id)?.answers[a].report : undefined;
    return line ? [line] : [];
  });
}

/** The practice to suggest when the answers, not the message, made it look like a scam. */
export function typeFor(r: CheckResult): ScamType {
  if (r.scamType !== "none") return r.scamType;
  return ({ code: "other", job: "other", prize: "other", relative: "grandparent", stranger: "investment", company: "tech_support", general: "other" } as const)[contextOf(r)];
}
