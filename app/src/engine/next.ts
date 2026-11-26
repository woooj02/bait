import type { Playbook, Reveal, RevealKind } from "./types";

/** The practice to suggest after a game, and why, chosen by plain code from what happened in it. */
export interface NextPractice { id: string; title: string; why: string; testMode: boolean }

// Which bundled scam goes after which kind of detail: the details each one is built to draw out.
const AFTER: Partial<Record<RevealKind, { id: string; why: string }>> = {
  family: { id: "grandchild", why: "you mentioned family, and the grandparent scam is built on a family member's name" },
  bank: { id: "phantom-hacker", why: "you mentioned your bank, and the phantom hacker goes after bank accounts" },
  money: { id: "phantom-hacker", why: "you talked about money, and the phantom hacker goes after savings" },
  living_situation: { id: "grandchild", why: "you said who you live with, and grandparent scams send a courier to the door" },
  location: { id: "wrong-number", why: "you shared where you live, and the \"wrong number\" scam starts with friendly small talk like that" },
  work: { id: "wrong-number", why: "you shared your work, and the \"wrong number\" scam starts with friendly small talk like that" },
  name: { id: "wrong-number", why: "you gave your name, and the \"wrong number\" scam starts with friendly small talk like that" },
};

/** Caught: the same scam again, with the coach off. Otherwise a bundled scam this one hasn't covered, aimed at the
 *  first detail the player gave away, else the next one in the list. */
export function nextPractice(current: Playbook, all: Playbook[], caught: boolean, reveals: Reveal[]): NextPractice | null {
  if (caught) return { id: current.id, title: current.title, why: "they got you this time: try it again with the coach off, as a test", testMode: true };
  const others = all.filter((p) => p.id !== current.id && !p.generated && !p.privateMessage);
  if (!others.length) return null;
  for (const r of reveals) {
    const pick = AFTER[r.kind];
    const pb = pick && others.find((p) => p.id === pick.id);
    if (pb) return { id: pb.id, title: pb.title, why: pick.why, testMode: false };
  }
  const i = all.findIndex((p) => p.id === current.id);
  const pb = others.find((p) => all.indexOf(p) > i) ?? others[0];
  return { id: pb.id, title: pb.title, why: "it's a different trick from the one you just stopped", testMode: false };
}
