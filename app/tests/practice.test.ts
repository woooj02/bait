import { describe, expect, it } from "vitest";
import { assertNotPrivate, debriefPayload, PrivacyError } from "../src/engine/ledger";
import { practiceFromMessage, MESSAGE_PRACTICE_ID } from "../src/engine/practice";
import { summarize } from "../src/engine/game";
import { asPlaybook } from "../src/engine/playbook";
import grandchild from "../src/content/grandchild.json";

const grand = asPlaybook(grandchild);
const msg = "Grandma it's me, I'm in trouble. I need $2,500 for a lawyer tonight. Please don't tell Mom. Call me at 720-555-0199";

describe("practise replying to a checked message", () => {
  it("starts the matching practice with the real message, marked private", () => {
    const pb = practiceFromMessage(msg, grand);
    expect(pb.id).toBe(MESSAGE_PRACTICE_ID);
    expect(pb.opener).toBe(msg);
    expect(pb.fictional.from).toBe("720-555-0199");
    expect(pb.privateMessage).toBe(true);
    expect(pb.stages).toEqual(grand.stages);
    expect(grand.opener).not.toBe(msg); // the bundled practice is untouched
  });
  it("blocks any cloud payload that holds part of the message", () => {
    expect(() => assertNotPrivate(`Write a debrief. The scammer said: "I need $2,500 for a lawyer tonight."`, msg)).toThrow(PrivacyError);
    expect(() => assertNotPrivate("Scam type: Grandparent scam. Warning signs: Asks you to keep it secret.", msg)).not.toThrow();
    expect(() => assertNotPrivate("anything", null)).not.toThrow();
  });
  it("the debrief payload for this practice holds none of the message", () => {
    const pb = practiceFromMessage(msg, grand);
    const game = { playbookId: pb.id, stageIdx: 1, stageTurns: 0, refusalsInStage: 0, turns: [], reveals: [], flagsShown: [], outcome: { kind: "blocked", turn: 2, stageId: "lawyer", reason: "You blocked and reported them." } };
    const payload = debriefPayload(pb, summarize(game as never, pb), "English");
    expect(() => assertNotPrivate(payload, pb.opener)).not.toThrow();
  });
});

import { backstopIntent } from "../src/engine/backstop";
describe("checking with family counts as pushing back", () => {
  it("reads calling the relative they named as a refusal (seen in a real Nano run on 2026-11-23)", () => {
    expect(backstopIntent("No. I'm calling her now.")).toBe("refuses");
    expect(backstopIntent("I'm going to call him first.")).toBe("refuses");
    expect(backstopIntent("I'll text her right now")).toBe("refuses");
  });
  it("leaves ordinary chat alone", () => {
    expect(backstopIntent("No. I still work part-time at the library.")).not.toBe("refuses");
    expect(backstopIntent("My daughter calls her every Sunday.")).not.toBe("refuses");
  });
});
