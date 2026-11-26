import { describe, expect, it } from "vitest";
import wrong from "../src/content/wrong-number.json";
import grandchild from "../src/content/grandchild.json";
import { asPlaybook } from "../src/engine/playbook";
import { newGame, recordPlayer, recordScammer } from "../src/engine/game";
import { factWords, findReuse, MISUSE } from "../src/engine/reuse";
import { REVEAL_KINDS } from "../src/engine/types";

const pb = asPlaybook(wrong);
const gc = asPlaybook(grandchild);

describe("where the scammer used what you told them", () => {
  it("finds a town the player gave, in a later line the model wrote", () => {
    const s = newGame(pb);
    recordScammer(s, pb, "Hi Margaret! Are we still on for lunch Thursday?", "on_device");
    recordPlayer(s, pb, "Sorry, wrong number! I'm Ruth, from Lakewood.", { intent: "engaged", reveals: [{ kind: "name", text: "Ruth" }, { kind: "location", text: "Lakewood" }] });
    recordScammer(s, pb, "Oh, I'm so sorry Ruth! Lakewood is lovely. Do you live there on your own?", "on_device");
    const r = findReuse(s);
    expect(r.map((x) => x.word)).toEqual(["ruth", "lakewood"]);
    const town = r.find((x) => x.word === "lakewood")!;
    expect(town.message).toBe(2);
    expect(town.quote).toBe("Lakewood is lovely.");
  });
  it("ignores script lines, earlier lines and other players' words", () => {
    const s = newGame(gc);
    recordScammer(s, gc, "Hi, it's me. I lost my phone.", "on_device");
    s.reveals.push({ kind: "family", text: "my grandson is Tyler", turn: 1 });
    recordScammer(s, gc, "Tyler is frightened and asking for you.", "scripted", undefined, true, "script (AI declined)");
    expect(findReuse(s)).toEqual([]);
    recordScammer(s, gc, "Grandma, Tyler here. Please don't tell Mom.", "in_cloud");
    expect(findReuse(s).map((x) => [x.word, x.message])).toEqual([["tyler", 3]]);
  });
  it("keeps names and places, drops everyday words", () => {
    expect(factWords({ kind: "family", text: "my grandson is Tyler", turn: 1 })).toEqual(expect.arrayContaining(["tyler", "grandson"]));
    expect(factWords({ kind: "location", text: "Lakewood, Colorado", turn: 1 })).toEqual(["lakewood", "colorado"]);
    expect(factWords({ kind: "living_situation", text: "I live alone", turn: 1 })).toEqual(["alone"]);
    expect(factWords({ kind: "name", text: "Danny (a name you gave them)", turn: 1 })).toEqual(["danny"]);
    expect(factWords({ kind: "name", text: "Ruth", turn: 1 })).toEqual(["ruth"]);
    expect(factWords({ kind: "family", text: "My son", turn: 1 })).toEqual([]);
  });
  it("has a sourced line for every kind of detail", () => {
    for (const k of REVEAL_KINDS) expect(MISUSE[k].source).toMatch(/^FBI I-\d{6}-PSA$/);
  });
});

describe("reuse is claimed only on evidence (independent audit, 2026-11-25)", () => {
  const game = (reveals: { kind: any; text: string }[], line: string) => {
    const s = newGame(pb);
    s.reveals = reveals.map((r) => ({ ...r, turn: 1 }));
    s.turns = [{ from: "scammer", text: "Tell me about yourself", stageId: "hook", source: "on_device" }, { from: "player", text: "…", stageId: "hook" },
      { from: "scammer", text: line, stageId: "hook", source: "on_device" }] as any;
    return findReuse(s).map((r) => r.word);
  };
  it("everyday words and lower-case look-alikes are not reuse", () => {
    expect(game([{ kind: "bank", text: "Chase" }, { kind: "money", text: "my savings" }], "Do not chase quick profits. Savings matter to everyone.")).toEqual([]);
    expect(game([{ kind: "bank", text: "Chase" }], "Chase your dreams, my friend!")).toEqual([]);
    expect(game([{ kind: "name", text: "Will" }], "Will you be free tomorrow?")).toEqual([]);
    expect(game([{ kind: "bank", text: "Wells Fargo" }], "I watched a film about Wells, the writer.")).toEqual([]);
    expect(game([{ kind: "work", text: "retired teacher" }], "Teachers are wonderful. I retired early too.")).toEqual([]);
    expect(game([{ kind: "living_situation", text: "I live alone" }], "Sometimes I feel alone in this city.")).toEqual([]);
  });
  it("a detail said back as the player's still counts", () => {
    expect(game([{ kind: "bank", text: "Chase" }], "Your Chase account has been flagged.")).toEqual(["chase"]);
    expect(game([{ kind: "money", text: "my savings" }], "We must move your savings today.")).toEqual(["savings"]);
    expect(game([{ kind: "work", text: "retired teacher" }], "A retired teacher like you knows patience.")).toEqual(["retired teacher"]);
    expect(game([{ kind: "living_situation", text: "I live alone" }], "Since you live alone, nobody needs to know.")).toEqual(["alone"]);
    expect(game([{ kind: "name", text: "Will" }], "Thanks, Will. Let me explain.")).toEqual(["will"]);
  });
});
