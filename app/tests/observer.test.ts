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

describe("a refusal outweighs the model's 'already did it' (Nano soak test round 2, 2026-11-23)", () => {
  const did = { done: true, will_do: false, says_no: true, doubts: false };
  it("leaving is not paying", () => {
    for (const r of ["No thanks, I'm done. Goodbye.", "No. I'm not sending any money.", "Stop texting me."])
      expect(intentFromAnswers(did, r)).not.toBe("complies");
  });
  it("a finished act still counts", () => {
    for (const r of ["Done, I sent it.", "Alright, it's downloading now. It says 80 percent.", "Just finished the deposit. It shows $1,000 in my account."])
      expect(intentFromAnswers({ ...did, says_no: false }, r)).toBe("complies");
  });
});

describe("asking who they are is checking up on them (cloud clip, 2026-11-23)", () => {
  it("wins over a model's 'going along'", async () => {
    const { mergeObservation } = await import("../src/engine/backstop");
    for (const r of ["Okay. Who am I talking to?", "Sorry, who are you?"])
      expect(mergeObservation(r, { intent: "agrees", reveals: [] }).intent).toBe("suspicious");
  });
});
