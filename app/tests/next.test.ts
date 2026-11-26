import { describe, expect, it } from "vitest";
import wrong from "../src/content/wrong-number.json";
import phantom from "../src/content/phantom-hacker.json";
import grandchild from "../src/content/grandchild.json";
import { asPlaybook } from "../src/engine/playbook";
import { nextPractice } from "../src/engine/next";

const all = [asPlaybook(wrong), asPlaybook(phantom), asPlaybook(grandchild)];
const [wn, ph, gc] = all;

describe("the next practice", () => {
  it("is the same scam with the coach off after being caught", () => {
    expect(nextPractice(ph, all, true, [])).toMatchObject({ id: ph.id, testMode: true });
  });
  it("follows the first detail given away, to a scam built to draw it out", () => {
    expect(nextPractice(wn, all, false, [{ kind: "family", text: "my grandson Jake", turn: 2 }])).toMatchObject({ id: gc.id, testMode: false });
    expect(nextPractice(gc, all, false, [{ kind: "bank", text: "Chase", turn: 2 }])).toMatchObject({ id: ph.id });
  });
  it("never suggests the scam just played, unless it was lost", () => {
    expect(nextPractice(gc, all, false, [{ kind: "family", text: "Tyler", turn: 1 }])!.id).not.toBe(gc.id);
  });
  it("moves on in order when nothing was given away", () => {
    expect(nextPractice(wn, all, false, [])!.id).toBe(ph.id);
    expect(nextPractice(gc, all, false, [])!.id).toBe(wn.id);
  });
  it("points only at bundled scams that exist", () => {
    for (const pb of all) for (const caught of [true, false]) expect(all.map((p) => p.id)).toContain(nextPractice(pb, all, caught, [{ kind: "money", text: "savings", turn: 1 }])!.id);
  });
});
