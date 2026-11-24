// "What to do", by kind of message. A fake grandchild and a fake toll bill need different first steps: call your
// relative on the number you know, or check the toll account on the toll company's own website. The steps follow the
// FTC pages linked under them (each opened in Chrome on 2026-11-23). Plain code: works without Gemini Nano.
import { contextOf, type Context } from "./followup";
import type { CheckResult } from "./check";

export interface Source { label: string; url: string }
export interface Advice { steps: string[]; sources: Source[] }

const FTC = "https://consumer.ftc.gov";
const S = {
  spam: { label: "Spam text messages", url: `${FTC}/articles/how-recognize-and-report-spam-text-messages` },
  phishing: { label: "Phishing scams", url: `${FTC}/articles/how-recognize-avoid-phishing-scams` },
  emergency: { label: "Fake family emergencies", url: `${FTC}/articles/scammers-use-fake-emergencies-steal-your-money` },
  investment: { label: "Investment scams", url: `${FTC}/articles/investment-scams` },
  romance: { label: "Romance scams", url: `${FTC}/articles/what-know-about-romance-scams` },
  techSupport: { label: "Tech support scams", url: `${FTC}/articles/how-spot-avoid-and-report-tech-support-scams` },
  code: { label: "Why someone asks for your code", url: `${FTC}/consumer-alerts/2024/03/whats-verification-code-why-would-someone-ask-me-it` },
  job: { label: "Job scams", url: `${FTC}/articles/job-scams` },
  prize: { label: "Prize and lottery scams", url: `${FTC}/articles/fake-prize-sweepstakes-and-lottery-scams` },
} satisfies Record<string, Source>;

const NEVER_PAY = "Never pay someone who contacted you with gift cards, crypto, a wire or cash.";

export const ADVICE: Record<Context, Advice> = {
  relative: {
    steps: [
      "Don't send money or gift cards yet, even if they say it's urgent.",
      "Call your relative on the number you already have, or call another family member, even if they asked you not to tell anyone.",
      "Ask something only the real person would know. A familiar voice isn't proof: scammers can copy a voice from videos online.",
    ],
    sources: [S.emergency],
  },
  stranger: {
    steps: [
      "Don't send money or crypto to someone you've only met by text or online, however kind they seem.",
      "Don't move to WhatsApp or Telegram, and don't install an investing app or site they suggest. The profits it shows are fake.",
      "Talk to someone you trust before you invest anything.",
    ],
    sources: [S.investment, S.romance],
  },
  company: {
    steps: [
      "Don't click the link or call the number in the message.",
      "Check it yourself: open the company's own app or website, or call the number on your card or bill.",
      "Never move your money to \"keep it safe\", let anyone control your computer, or pay with gift cards, crypto or a wire.",
    ],
    sources: [S.phishing, S.techSupport],
  },
  code: {
    steps: [
      "Never give the code to anyone, even someone who says they're from the company or your bank. It's only for you to sign in.",
      "If someone asks you for it, it's a scam: stop answering, block the number and report it.",
      "Worried about the account? Contact the company yourself, with the number on your statement or in its app.",
    ],
    sources: [S.code],
  },
  job: {
    steps: [
      "Never pay to get a job, and never send back part of a check they sent you.",
      "Look the company up yourself, with words like \"scam\" or \"review\", and contact it through its own website.",
      "Don't give your bank details or Social Security number by text.",
    ],
    sources: [S.job],
  },
  prize: {
    steps: [
      "Never pay a fee, taxes or shipping to collect a prize. Real prizes are free.",
      "Don't give your bank or card details to claim it.",
      "Check on the company's own website, not with the link in the message.",
    ],
    sources: [S.prize],
  },
  general: {
    steps: [
      "Don't reply, click links or call numbers in the message.",
      "Check it yourself: contact the company or person using a number or website you already know.",
      NEVER_PAY,
    ],
    sources: [S.spam, S.phishing],
  },
};

export const adviceFor = (r: CheckResult): Advice => ADVICE[contextOf(r)];
