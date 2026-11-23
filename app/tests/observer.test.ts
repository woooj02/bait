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
