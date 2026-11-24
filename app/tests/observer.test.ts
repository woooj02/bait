import { describe, expect, it } from "vitest";
import dev from "./observer-dev.json";
import heldout from "./observer-test.json";
import { backstopIntent, backstopReveals } from "../src/engine/backstop";
import { score, type LabelledReply } from "../src/engine/score";
import type { Observation } from "../src/engine/types";

// The backstop is tuned on the dev set only. The held-out set was written before tuning and is never tuned on.
function run(set: LabelledReply[]) {
  const got = new Map<string, Observation>();
  for (const r of set) got.set(r.id, { intent: backstopIntent(r.reply), reveals: backstopReveals(r.reply) });
  return score(set, got);
}

describe("regex backstop on labelled replies", () => {
  it("dev set", () => {
    const s = run(dev as LabelledReply[]);
    if (import.meta.env.SHOW) console.log("DEV", JSON.stringify(s));
    expect(s.n).toBe(100);
  });
  it("held-out test set", () => {
    const s = run(heldout as LabelledReply[]);
    if (import.meta.env.SHOW) console.log("HELDOUT", JSON.stringify(s));
    expect(s.n).toBe(30);
  });
});

import { intentFromAnswers } from "../src/engine/backstop";
describe("a model's yes needs words of commitment (Nano soak test, 2026-11-23)", () => {
  const yes = { done: false, will_do: true, says_no: false, doubts: false };
  it("a pleasantry at a money request is chatting, not agreeing", () => {
    for (const r of ["That sounds nice.", "That sounds lovely, tell me more.", "Really? Tell me more.", "Oh I see. How is your day going?"])
      expect(intentFromAnswers(yes, r)).toBe("engaged");
  });
  it("a real yes still counts", () => {
    for (const r of ["Okay, sure.", "Okay, I'll send it today.", "How much should I move?", "Can I pay part of it now?", "I'm at the store buying them now.", "What's the website?"])
      expect(intentFromAnswers(yes, r)).toBe("agrees");
  });
});
