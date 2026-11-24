// "Practise replying to this message": the checked message becomes the opening text of the matching practice.
// It holds a real message, so it lives only in this tab (sessionStorage), is never shared or saved as a drill,
// and is only ever played by Gemini Nano or the fixed script (play.ts and ai.ts both enforce this).
import type { Playbook } from "./types";

export const MESSAGE_PRACTICE_ID = "your-message";
const KEY = "bait.messagePractice";
const PHONE = /(?:\+?1[-. ]?)?\(?\b\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b/;
const EMAIL = /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/;

export function practiceFromMessage(message: string, base: Playbook): Playbook {
  const opener = message.trim().replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").slice(0, 800);
  return {
    ...structuredClone(base),
    id: MESSAGE_PRACTICE_ID,
    title: "The message you checked",
    subtitle: `Practise replying to it. It goes on the way ${base.title.replace(/^The /, "the ")} scam usually does.`,
    opener,
    fictional: { ...base.fictional, from: PHONE.exec(message)?.[0] ?? EMAIL.exec(message)?.[0] ?? "Unknown sender" },
    generated: undefined,
    privateMessage: true,
  };
}

export function keepMessagePractice(pb: Playbook): void { sessionStorage.setItem(KEY, JSON.stringify(pb)); }

export function messagePractice(): Playbook | undefined {
  try {
    const pb = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Playbook | null;
    return pb?.privateMessage && pb.id === MESSAGE_PRACTICE_ID ? pb : undefined;
  } catch { return undefined; }
}
