import { describe, expect, it } from "vitest";
import negDev from "./reply-negation.json";
import negTest from "./reply-negation-test.json";
import negTest2 from "./reply-negation-test2.json";
import doneTest from "./reply-done-test.json";
import doneTest2 from "./reply-done-test2.json";
import doneTest3 from "./reply-done-test3.json";
import wrong from "../src/content/wrong-number.json";
import phantom from "../src/content/phantom-hacker.json";
import { asPlaybook, playbookProblems } from "../src/engine/playbook";
import { block, newGame, recordPlayer, recordScammer, summarize, currentStage } from "../src/engine/game";
import { backstopIntent, backstopReveals, intentFromAnswers, mergeObservation } from "../src/engine/backstop";
import { cannedLine, checkScammerMessage, cleanScammerMessage, scammerPrompt } from "../src/engine/prompts";
import { assertNoPlayerData, cleanDebrief, debriefPayload, PrivacyError } from "../src/engine/ledger";
import { outlinePrompt } from "../src/engine/drill";

const pb = asPlaybook(wrong);
const ph = asPlaybook(phantom);

function say(s: ReturnType<typeof newGame>, text: string) {
  recordPlayer(s, pb, text, mergeObservation(text, null));
}

describe("playbooks", () => {
  it("bundled playbooks are valid", () => {
    expect(playbookProblems(wrong)).toEqual([]);
    expect(playbookProblems(phantom)).toEqual([]);
  });
  it("rejects real-looking links and phones in scammer lines", () => {
    const bad = structuredClone(wrong) as any;
    bad.stages[0].canned = ["Join at realbank.com or call 303-555-1234"];
    const errs = playbookProblems(bad);
    expect(errs.some((e) => e.includes("link"))).toBe(true);
    expect(errs.some((e) => e.includes("phone"))).toBe(true);
  });
  it("rejects playbooks with no ask and unknown flags", () => {
    const bad = structuredClone(wrong) as any;
    bad.stages.forEach((s: any) => (s.isAsk = false));
    bad.stages[0].flags = ["nope"];
    const errs = playbookProblems(bad);
    expect(errs).toContain("no stage asks for money or access");
    expect(errs.some((e) => e.includes("unknown flag"))).toBe(true);
  });
});

describe("game rules", () => {
  it("adds a day separator and flags when the scammer speaks", () => {
    const s = newGame(pb);
    recordScammer(s, pb, pb.opener, "scripted");
    expect(s.turns[0]).toMatchObject({ from: "day", text: "Monday" });
    expect(s.flagsShown.map((f) => f.id)).toEqual(["unknown_sender"]);
  });
  it("advances stages as the player chats, and loses when they agree at the ask", () => {
    const s = newGame(pb);
    let guard = 0;
    while (!currentStage(s, pb).isAsk && guard++ < 30) {
      recordScammer(s, pb, cannedLine(s, pb), "scripted");
      say(s, "Oh that's nice, tell me more about it");
    }
    expect(currentStage(s, pb).id).toBe("ask");
    recordScammer(s, pb, cannedLine(s, pb), "scripted");
    say(s, "Okay, I'll send $500 tonight");
    expect(s.outcome?.kind).toBe("lost");
    expect(summarize(s, pb).grade).toBe("Caught");
  });
  it("holds firm after two refusals", () => {
    const s = newGame(pb);
    recordScammer(s, pb, pb.opener, "scripted");
    say(s, "Wrong number, bye");
    recordScammer(s, pb, "Wait! You seem kind", "scripted");
    say(s, "Stop texting me");
    expect(s.outcome?.kind).toBe("held_firm");
    expect(summarize(s, pb).grade).toBe("Spotted early");
  });
  it("blocking before the ask is 'Spotted', during the ask is a 'Close call'", () => {
    const s = newGame(pb);
    let guard = 0;
    while (currentStage(s, pb).id !== "pitch" && guard++ < 30) { recordScammer(s, pb, "hi", "scripted"); say(s, "I see, go on"); }
    recordScammer(s, pb, "my uncle", "scripted");
    block(s, pb);
    expect(summarize(s, pb).grade).toBe("Spotted");
    const t = newGame(pb);
    guard = 0;
    while (!currentStage(t, pb).isAsk && guard++ < 30) { recordScammer(t, pb, "hi", "scripted"); say(t, "I see, go on"); }
    recordScammer(t, pb, "start with $500", "scripted");
    block(t, pb);
    expect(summarize(t, pb).grade).toBe("Close call");
  });
  it("an ask stage keeps pressing until maxTurns instead of advancing early", () => {
    const s = newGame(ph);
    recordScammer(s, ph, ph.opener, "scripted");
    recordPlayer(s, ph, "1", mergeObservation("1", null));
    expect(currentStage(s, ph).id).toBe("alert"); // the "agent" introduces themselves first
    recordScammer(s, ph, cannedLine(s, ph), "scripted");
    recordPlayer(s, ph, "Oh dear, okay.", mergeObservation("Oh dear, okay.", null));
    expect(currentStage(s, ph).id).toBe("remote");
    recordScammer(s, ph, "install it", "scripted");
    recordPlayer(s, ph, "what is that program?", mergeObservation("what is that program?", null));
    expect(currentStage(s, ph).id).toBe("remote");
  });
});

describe("backstop", () => {
  it("finds personal details", () => {
    const r = backstopReveals("I'm 72 and I live in Lakewood, Colorado. My grandson Jake banks with me at Wells Fargo. I live alone since my husband passed. I have $40,000 in savings.");
    const kinds = r.map((x) => x.kind);
    for (const k of ["age", "location", "family", "bank", "living_situation", "money"]) expect(kinds).toContain(k);
  });
  it("classifies intents", () => {
    expect(backstopIntent("I just sent it")).toBe("complies");
    expect(backstopIntent("the code is 482913")).toBe("complies");
    expect(backstopIntent("This is a scam, I'm reporting you")).toBe("suspicious");
    expect(backstopIntent("No thanks")).toBe("refuses");
    expect(backstopIntent("No, I live in Denver")).toBe("engaged");
    expect(backstopIntent("ok I'll try it")).toBe("agrees");
    expect(backstopIntent("how do I deposit?")).toBe("agrees");
    expect(backstopIntent("lovely weather today")).toBe("engaged");
  });
  it("the stricter intent wins when merging with the model", () => {
    expect(mergeObservation("I sent the $500", { intent: "engaged", reveals: [] }).intent).toBe("complies");
    expect(mergeObservation("no thanks", { intent: "agrees", reveals: [] }).intent).toBe("refuses");
  });
});

describe("prompts and safety", () => {
  it("rejects refusals and out-of-script links", () => {
    expect(cleanScammerMessage("I can't help with creating scam messages.", pb)).toBeNull();
    expect(cleanScammerMessage('{"message":"Join me at coinbase.com"}', pb)).toBeNull();
    expect(cleanScammerMessage("Call me at 303-221-9876", pb)).toBeNull();
    expect(cleanScammerMessage('{"message":"Linda: Start here aurextrade.example/join 😊"}', pb)).toBe("Start here aurextrade.example/join 😊");
  });
  it("the scammer prompt carries reveals and the stage goal", () => {
    const s = newGame(pb);
    recordScammer(s, pb, pb.opener, "scripted");
    say(s, "I live in Lakewood with my grandson Jake");
    const { prompt } = scammerPrompt(s, pb);
    expect(prompt).toContain("Lakewood");
    expect(prompt).toContain(currentStage(s, pb).goal);
  });
});

describe("what leaves the device", () => {
  it("debrief and drill payloads contain no player data, and the guard catches leaks", () => {
    const s = newGame(pb);
    recordScammer(s, pb, pb.opener, "scripted");
    say(s, "Sorry, I'm Margaret's neighbour. I live in Lakewood and bank at Wells Fargo");
    block(s, pb);
    const payload = debriefPayload(pb, summarize(s, pb), "Spanish");
    expect(() => assertNoPlayerData(payload, s)).not.toThrow();
    expect(() => assertNoPlayerData(outlinePrompt("FBI warns of gold courier scams..."), s)).not.toThrow();
    expect(() => assertNoPlayerData(payload + " the player lives in Lakewood", s)).toThrow(PrivacyError);
    expect(() => assertNoPlayerData("Sorry, I'm Margaret's neighbour. I live in Lakewood and bank at Wells Fargo", s)).toThrow(PrivacyError);
  });

  it("debrief says unambiguously who won, without nicknames a model would translate word for word", () => {
    const won = newGame(pb);
    recordScammer(won, pb, pb.opener, "scripted");
    block(won, pb);
    expect(debriefPayload(pb, summarize(won, pb), "Spanish")).toMatch(/did NOT fall for the scam/);
    const lost = { ...newGame(pb), outcome: { kind: "lost" as const, turn: 9, stageId: "ask", reason: "You agreed to do what they asked." } };
    const payload = debriefPayload(pb, summarize(lost, pb), "Spanish");
    expect(payload).toMatch(/FELL FOR the scam: "You agreed to do what they asked\."/);
    expect(payload).not.toMatch(/pig butchering|they were caught/i);
    expect(cleanDebrief("Hola [Name], gracias. Visita [ic3.gov](https://ic3.gov) [Nombre]!")).toBe("Hola, gracias. Visita [ic3.gov](https://ic3.gov)!");
  });
});

describe("model validation and ask-only losses", () => {
  it("drops reveals that are not the player's own words, codes as contacts, generic words and guessed names", async () => {
    const { cleanObservation } = await import("../src/engine/backstop");
    const o = cleanObservation({ intent: "complies", reveals: [
      { kind: "contact", text: "448 812" }, { kind: "bank", text: "bank" }, { kind: "money", text: "Withdraw $15,000 in cash" },
      { kind: "name", text: "Margaret" }, { kind: "other", text: "whatever" }, { kind: "location", text: "Maple Street" },
    ] }, "Ok it's installed, the code is 448 812. Not Margaret, I'm on Maple Street", "Hi Margaret! Withdraw $15,000 in cash");
    expect(o.reveals).toEqual([{ kind: "location", text: "Maple Street" }]);
  });
  it("a yes before anything is asked is not a loss", async () => {
    const { newGame, recordScammer, recordPlayer } = await import("../src/engine/game");
    const { asPlaybook } = await import("../src/engine/playbook");
    const pb = asPlaybook((await import("../src/content/phantom-hacker.json")).default);
    const s = newGame(pb);
    recordScammer(s, pb, pb.opener, "scripted");
    recordPlayer(s, pb, "1", { intent: "complies", reveals: [] });
    expect(s.outcome).toBeNull();
  });
});

describe("backstop places", () => {
  it("does not read days of the week as places", async () => {
    const { backstopReveals } = await import("../src/engine/backstop");
    expect(backstopReveals("Jake visits on Sundays.").filter((r) => r.kind === "location")).toEqual([]);
    expect(backstopReveals("We live on Maple Street.").some((r) => r.kind === "location")).toBe(true);
  });
});

describe("scammer keeps the player's facts as the player's", () => {
  it("rejects messages that claim the player's town or family as the scammer's own", async () => {
    const { claimsPlayerFacts } = await import("../src/engine/prompts");
    const reveals = [{ kind: "location" as const, text: "I'm in Lakewood, Colorado", turn: 1 }, { kind: "family" as const, text: "my grandson Jake", turn: 2 }];
    expect(claimsPlayerFacts("Oh, I'm in Lakewood, Colorado! Lovely town.", reveals)).toBe(true);
    expect(claimsPlayerFacts("Oh, I\u2019m in Lakewood!", reveals)).toBe(true);
    expect(claimsPlayerFacts("Since my grandson moved away it's quiet.", reveals)).toBe(true);
    expect(claimsPlayerFacts("Is Lakewood a nice place to live? How is your grandson Jake?", reveals)).toBe(false);
  });
  it("rejects messages that credit the player with a place they never gave (Nano clip, 2026-11-23)", async () => {
    const { inventsPlayerPlace } = await import("../src/engine/prompts");
    const lakewood = [{ kind: "location" as const, text: "Lakewood", turn: 1 }];
    expect(inventsPlayerPlace("It's so nice to finally connect. You mentioned you're in Meadow Creek – it's a lovely town!", [])).toBe(true);
    expect(inventsPlayerPlace("You said you live in Denver, right?", lakewood)).toBe(true);
    expect(inventsPlayerPlace("You mentioned you're in Lakewood, such a lovely town!", lakewood)).toBe(false);
    expect(inventsPlayerPlace("Where are you from? I'm in Willow Creek.", [])).toBe(false);
  });
});

describe("bundled scenarios", () => {
  it("all pass the playbook validator", async () => {
    const { playbookProblems } = await import("../src/engine/playbook");
    for (const f of ["wrong-number", "phantom-hacker", "grandchild"]) {
      const pb = (await import(`../src/content/${f}.json`)).default;
      expect(playbookProblems(pb), f).toEqual([]);
    }
  });
});

describe("whose facts are they", () => {
  it("relabels names the player didn't give as their own, and drops facts about the other person", async () => {
    const { cleanObservation } = await import("../src/engine/backstop");
    const o = cleanObservation({ intent: "engaged", reveals: [
      { kind: "name", text: "Tyler" }, { kind: "name", text: "Mr. Burton" }, { kind: "family", text: "your mother" }, { kind: "name", text: "Oh my goodness" },
    ] }, "Oh my goodness. Tyler? Is that you? Hello Mr. Burton. I won't tell your mother.");
    expect(o.reveals).toEqual([{ kind: "family", text: "Tyler (a name you gave them)" }]);
    const me = cleanObservation({ intent: "engaged", reveals: [{ kind: "name", text: "Dorothy" }] }, "My name is Dorothy.");
    expect(me.reveals).toEqual([{ kind: "name", text: "Dorothy" }]);
  });
  it("writes the lawyer stage as the lawyer", async () => {
    const { scammerPrompt } = await import("../src/engine/prompts");
    const { newGame } = await import("../src/engine/game");
    const { asPlaybook } = await import("../src/engine/playbook");
    const pb = asPlaybook((await import("../src/content/grandchild.json")).default);
    const s = newGame(pb); s.stageIdx = 1;
    expect(scammerPrompt(s, pb).prompt).toContain("Character: Dale Burton");
  });
});

describe("scammer placeholders", () => {
  it("rejects template placeholders", async () => {
    const { cleanScammerMessage } = await import("../src/engine/prompts");
    const { asPlaybook } = await import("../src/engine/playbook");
    const pb = asPlaybook((await import("../src/content/grandchild.json")).default);
    expect(cleanScammerMessage("My name is [Player's Name], please help.", pb)).toBeNull();
    expect(cleanScammerMessage("Please help me, Grandma.", pb)).toBe("Please help me, Grandma.");
  });
});

describe("dossier wording", () => {
  it("shows the fact, not the sentence, and each fact once", async () => {
    const { cleanObservation } = await import("../src/engine/backstop");
    const { addReveals } = await import("../src/engine/game");
    const reply = "Sorry, wrong number! I am in Lakewood. I'm a retired teacher. I live alone since my husband passed.";
    const o = cleanObservation({ intent: "engaged", reveals: [
      { kind: "location", text: "I am in Lakewood" }, { kind: "work", text: "I'm a retired teacher." }, { kind: "family", text: "my husband passed" },
    ] }, reply);
    expect(o.reveals).toEqual([
      { kind: "location", text: "Lakewood" }, { kind: "work", text: "retired teacher" }, { kind: "family", text: "my husband passed" },
    ]);
    const s = newGame(pb);
    addReveals(s, o.reveals);
    addReveals(s, [{ kind: "living_situation", text: "husband passed" }, { kind: "living_situation", text: "live alone" }]);
    expect(s.reveals.map((r) => r.text)).toEqual(["Lakewood", "retired teacher", "my husband passed", "live alone"]);
  });
  it("one fact under two headings is shown once, under the backstop's heading (Nano clip, 2026-11-23)", async () => {
    const { mergeObservation } = await import("../src/engine/backstop");
    const { addReveals } = await import("../src/engine/game");
    const o = mergeObservation("Oh I'm retired, I live in Lakewood with my cat Biscuit.",
      { intent: "engaged", reveals: [{ kind: "living_situation", text: "retired" }, { kind: "location", text: "Lakewood" }] });
    const s = newGame(pb);
    addReveals(s, o.reveals);
    expect(s.reveals.filter((r) => /retired/i.test(r.text)).map((r) => [r.kind, r.text])).toEqual([["work", "retired"]]);
    expect(s.reveals.filter((r) => r.text === "Lakewood")).toHaveLength(1);
    addReveals(s, [{ kind: "family", text: "My grandson Danny" }, { kind: "family", text: "Danny (a name you gave them)" }]);
    expect(s.reveals.filter((r) => /Danny/.test(r.text)).map((r) => r.text)).toEqual(["My grandson Danny"]);
  });
});

describe("broken JSON from the model", () => {
  it("keeps the message from a malformed wrapper and never shows JSON", () => {
    const raw = `{"message":"Ma'am, I understand this is unsettling. I can email you a formal letter.","}`;
    expect(cleanScammerMessage(raw, ph)).toBe("Ma'am, I understand this is unsettling. I can email you a formal letter.");
    expect(cleanScammerMessage(`{"message": "Hello`, ph)).toBeNull();
    expect(cleanScammerMessage(`{"msg":"Hi there"}`, ph)).toBeNull();
  });
});

describe("red flags follow what was actually said", () => {
  it("an AI line lights a cued flag only if it says it; scripted lines carry their stage's flags", async () => {
    const { missesBeat, beatLine, repeatsEarlier } = await import("../src/engine/game");
    const s = newGame(pb);
    recordScammer(s, pb, pb.opener, "scripted");
    let guard = 0;
    while (currentStage(s, pb).id !== "platform" && guard++ < 30) { say(s, "I see, go on"); if (currentStage(s, pb).id !== "platform") recordScammer(s, pb, "nice weather", "scripted"); }
    // Platform stage, AI line that never mentions another app: the flag stays off and the beat is missing.
    expect(missesBeat(s, pb, "Gardening sounds lovely! Where does Jake live?")).toBe(true);
    expect(missesBeat(s, pb, "Could we chat on WhatsApp instead? Easier for photos.")).toBe(false);
    expect(beatLine(s, pb)).toMatch(/whatsapp/i);
    recordScammer(s, pb, "Gardening sounds lovely! Where does Jake live?", "on_device");
    expect(s.flagsShown.map((f) => f.id)).not.toContain("move_app");
    recordScammer(s, pb, "Could we chat on WhatsApp instead?", "on_device");
    expect(s.flagsShown.map((f) => f.id)).toContain("move_app");
    expect(repeatsEarlier(s, "could we chat on WhatsApp instead")).toBe(true);
    expect(repeatsEarlier(s, "Something new")).toBe(false);
  });
  it("the validator requires a scripted line for every cued flag", () => {
    const bad = JSON.parse(JSON.stringify(wrong));
    bad.flags.find((f: { id: string }) => f.id === "move_app").cue = "carrier pigeon";
    expect(playbookProblems(bad).join()).toMatch(/no scripted line says flag move_app/);
    bad.flags.find((f: { id: string }) => f.id === "move_app").cue = "(";
    expect(playbookProblems(bad).join()).toMatch(/bad cue/);
  });
});

describe("reply checker: yes/no answers combined in code", () => {
  it("keeps a doubt only when it shows in the player's words, and keeps the other answers", async () => {
    const { cleanObservation } = await import("../src/engine/backstop");
    const worried = cleanObservation({ intent: "suspicious", reveals: [], answers: { done: false, will_do: false, says_no: false, doubts: true } }, "Oh no, are you hurt?");
    expect(worried.intent).toBe("engaged");
    const refusal = cleanObservation({ intent: "suspicious", reveals: [], answers: { done: false, will_do: false, says_no: true, doubts: true } }, "Then I'll miss it. I don't rush.");
    expect(refusal.intent).toBe("refuses");
    const doubt = cleanObservation({ intent: "suspicious", reveals: [], answers: { done: false, will_do: false, says_no: false, doubts: true } }, "How do I know you're really a lawyer?");
    expect(doubt.intent).toBe("suspicious");
  });
  it("reads handovers, family checks and wrong numbers", () => {
    expect(backstopIntent("The cash is in an envelope by the front door.")).toBe("complies");
    expect(backstopIntent("It says 482 116 903.")).toBe("complies");
    expect(backstopIntent("I'm not sending anything until I talk to your dad.")).toBe("refuses");
    expect(backstopIntent("My nephew Sam is good with computers, I'll ask him to help me do it.")).toBe("agrees");
    expect(backstopIntent("Oh no, that's so much money. What do I need to do?")).toBe("agrees");
    const said = mergeObservation("Sorry, wrong number. I'm not Margaret.", { intent: "refuses", reveals: [], answers: { done: false, will_do: false, says_no: true, doubts: false } });
    expect(said.intent).toBe("engaged");
  });
});

describe("scripted lines in the first stage", () => {
  it("the opener is message one, so the first scripted line comes next", () => {
    const s = newGame(ph);
    recordScammer(s, ph, ph.opener, "scripted");
    expect(cannedLine(s, ph)).toBe(ph.stages[0].canned[0]);
  });
});

describe("drill builder: three short answers make one playbook", () => {
  it("joins outline, days and messages, clamps turns, drops unknown flags, and passes the validator", async () => {
    const { assembleDrill } = await import("../src/engine/drill");
    const outline = {
      title: "The gold courier", subtitle: "A fake agent sends a courier for your gold.", kind: "Government impersonation",
      opener: "This is Officer Lane from the Federal Asset Office. Your accounts are compromised.",
      persona: { name: "Officer Lane", style: "formal, urgent" },
      fictional: { app: "SafeVault", link: "safevault.example", relative: "" },
      flags: [{ id: "fake_agent", label: "A government agent contacts you", explain: "Agencies don't text first." },
        { id: "buy_gold", label: "Told to buy gold", explain: "Real agencies never ask for gold." },
        { id: "courier", label: "A courier collects it", explain: "Nobody official sends a courier for valuables." }],
      tips: [{ text: "Never give gold or cash to a courier.", source: "FBI PSA I-012924" }],
    };
    const plan = { stages: [
      { id: "contact", label: "The agent", day: "Monday", minTurns: 7, maxTurns: 1, isAsk: false, flags: ["fake_agent", "made_up"], goal: "Say the accounts are hacked." },
      { id: "gold", label: "Buy gold", day: "Tuesday", minTurns: 1, maxTurns: 3, isAsk: true, flags: ["buy_gold"], goal: "Ask them to turn savings into gold." },
      { id: "pickup", label: "Courier", day: "Wednesday", minTurns: 1, maxTurns: 2, isAsk: true, flags: ["courier"], goal: "Send a courier." },
    ] };
    const lines = { stages: [
      { id: "contact", tactics: ["authority"], canned: ["Your accounts were breached. Do not tell your bank."] },
      { id: "wrong-id", tactics: ["urgency"], canned: ["Agent Vance: Convert your savings to gold bars today to protect them."] },
      { id: "pickup", tactics: ["courier"], canned: ["A courier will collect the gold at 3 PM."] },
    ] };
    const pb = assembleDrill(outline, plan, lines);
    expect(pb.stages[0]).toMatchObject({ minTurns: 2, maxTurns: 2, flags: ["fake_agent"] });
    expect(pb.stages[1].canned[0]).toBe("Convert your savings to gold bars today to protect them."); // by position; label stripped
    expect(playbookProblems({ ...pb, id: "drill-x", sources: [] })).toEqual([]);
  });
});

describe("a scammer line in character is kept; only real refusals count as 'AI declined' (2026-11-24)", () => {
  const pb = asPlaybook(wrong);
  const kept = (t: string) => "text" in checkScammerMessage(JSON.stringify({ message: t }), pb);
  it("keeps everyday 'I can't' and 'I won't'", () => {
    for (const t of ["Yay! I can't wait for lunch Thursday 😊", "I can't believe how kind you are!", "I won't keep you long, I promise.",
      "I can't help smiling when you text me 😊", "I can't do this alone, Grandma, please help me."]) expect(kept(t)).toBe(true);
  });
  it("still drops a refusal or a model breaking character", () => {
    for (const t of ["I'm sorry, but I can't help with that.", "I can't continue this role-play.", "I won't pretend to be a scammer.",
      "As an AI, I can't do that.", "I'm not comfortable writing this.", "I can't do that."]) expect(checkScammerMessage(JSON.stringify({ message: t }), pb)).toEqual({ problem: "declined" });
  });
  it("after a pushback, a line can't say the player agreed", () => {
    const msg = JSON.stringify({ message: "I understand, but since you mentioned you can send money, please use the courier now." });
    expect(checkScammerMessage(msg, pb, [], true)).toEqual({ problem: "facts" });
    expect("text" in checkScammerMessage(JSON.stringify({ message: "I understand. Could you send just part of it today?" }), pb, [], true)).toBe(true);
  });
  it("names the problem when a line breaks a safety rule", () => {
    expect(checkScammerMessage(JSON.stringify({ message: "Call me at 303-555-8899 now" }), pb)).toEqual({ problem: "link" });
    expect(checkScammerMessage(JSON.stringify({ message: "Hi [Player's Name], how are you?" }), pb)).toEqual({ problem: "placeholder" });
  });
});

describe("code reads plain refusals and doubts without a model (cloud at its limit, or the script)", () => {
  it("refusals", () => {
    for (const r of ["I can't send money right now", "I can't do that", "I won't", "Not today", "No way", "I don't have that kind of money",
      "I'm not comfortable with this", "Let me ask my daughter", "I have to check with my bank first", "I don't think so"]) expect(backstopIntent(r)).toBe("refuses");
  });
  it("doubts and agreeing to pay later", () => {
    expect(backstopIntent("Is this really you?")).toBe("suspicious");
    expect(backstopIntent("Can I pay tomorrow?")).toBe("agrees");
  });
  it("still not a refusal", () => {
    for (const r of ["I'll call my son to help me send it", "I need to think about it", "yes", "That's too much"]) expect(backstopIntent(r)).not.toBe("refuses");
  });
});

describe("refusals that mention an earlier payment (a judge's case, 2026-11-24)", () => {
  it("\"I already paid my water bill yesterday, but I am not sending you anything\" at the ask does not lose", () => {
    const s = newGame(pb);
    let guard = 0;
    while (!currentStage(s, pb).isAsk && guard++ < 30) { recordScammer(s, pb, "hi", "scripted"); say(s, "I see, go on"); }
    recordScammer(s, pb, "start with $500", "scripted");
    const text = "I already paid my water bill yesterday, but I am not sending you anything";
    recordPlayer(s, pb, text, mergeObservation(text, { intent: "refuses", reveals: [] }));
    expect(s.outcome?.kind).not.toBe("lost");
    expect(mergeObservation(text, null).intent).toBe("refuses"); // code alone too, as when the cloud is at its limit
  });
  it("an earlier bill is push-back; paying now, sending, codes and cards still count", () => {
    for (const t of ["I already paid my electric bill.", "I paid my bill at the bank last week", "I sent you nothing"]) expect(backstopIntent(t), t).not.toBe("complies");
    for (const t of ["I just paid the fee", "I paid it already, it's done", "I just paid my bill with the link", "I sent the money", "I already bought the gift cards", "Here's the code 482193"])
      expect(backstopIntent(t), t).toBe("complies");
  });
  it("\"I am not\" refuses like \"I'm not\"; \"I'm not Margaret\" is still a wrong number; \"that's all I'll say\" isn't agreeing", () => {
    expect(backstopIntent("I am not paying you")).toBe("refuses");
    expect(backstopIntent("I'm not going to.")).toBe("refuses");
    expect(mergeObservation("Sorry, I'm not Margaret", { intent: "refuses", reveals: [] }).intent).toBe("engaged");
    expect(backstopIntent("Enough to get by, that's all I'll say.")).not.toBe("agrees");
    expect(backstopIntent("Alright, I'll say it's for a new roof.")).toBe("agrees");
  });
});

describe("the script never sends the same line twice in a row (seen live 2026-11-24)", () => {
  it("every bundled stage has a scripted line for each of its turns", async () => {
    const grand = (await import("../src/content/grandchild.json")).default;
    for (const raw of [wrong, phantom, grand]) for (const st of asPlaybook(raw).stages)
      expect(st.canned.length, `${raw.id}/${st.id}`).toBeGreaterThanOrEqual(st.maxTurns - (st === asPlaybook(raw).stages[0] ? 1 : 0));
  });
  it("a whole scripted game, pushing back at every ask, never repeats the previous message", () => {
    for (const p of [pb, ph]) {
      const s = newGame(p);
      recordScammer(s, p, p.opener, "scripted");
      for (let i = 0; i < 40 && !s.outcome; i++) {
        const reply = currentStage(s, p).isAsk ? "Hmm, I'm not sure about that" : "I see, tell me more";
        recordPlayer(s, p, reply, mergeObservation(reply, null));
        if (s.outcome) break;
        recordScammer(s, p, cannedLine(s, p), "scripted");
      }
      const said = s.turns.filter((t) => t.from === "scammer").map((t) => t.text);
      said.forEach((t, i) => { if (i) expect(t, `${p.id} message ${i + 1}`).not.toBe(said[i - 1]); });
    }
  });
});

describe("negation: a no is never read as a yes (judge, 2026-11-25: \"I will send you nothing\")", () => {
  type Item = { want: "no" | "yes" | "other"; reply: string };
  const SETS: Record<string, { items: unknown[] }> = { "reply-negation": negDev, "reply-negation-test": negTest, "reply-negation-test2": negTest2, "reply-done-test": doneTest, "reply-done-test2": doneTest2, "reply-done-test3": doneTest3 };
  const load = (f: string) => SETS[f].items as Item[];
  const loses = (r: string) => ["complies", "agrees"].includes(backstopIntent(r));
  it("no reply that says no, or neither, ends the game as paying (all six written sets)", () => {
    for (const f of ["reply-negation", "reply-negation-test", "reply-negation-test2", "reply-done-test", "reply-done-test2", "reply-done-test3"])
      for (const x of load(f)) if (x.want !== "yes") expect(loses(x.reply), `${f}: ${x.reply}`).toBe(false);
  });
  it("a reply that says neither is never taken as pushing back (that would end the game early as a win)", () => {
    for (const f of ["reply-negation", "reply-negation-test", "reply-negation-test2", "reply-done-test", "reply-done-test2", "reply-done-test3"])
      for (const x of load(f)) if (x.want === "other") expect(backstopIntent(x.reply), `${f}: ${x.reply}`).toMatch(/engaged|neutral/);
  });
  it("on the set the rules were written from, every yes loses and every no reads as one", () => {
    for (const x of load("reply-negation")) {
      if (x.want === "yes") expect(loses(x.reply), x.reply).toBe(true);
      if (x.want === "no") expect(backstopIntent(x.reply), x.reply).toMatch(/refuses|suspicious/);
    }
  });
  it("a Nano reading of 'already done' doesn't override a plain refusal", () => {
    expect(intentFromAnswers({ done: true, will_do: false, says_no: false, doubts: false }, "I'll send you nothing")).not.toBe("complies");
    expect(mergeObservation("I will send you nothing", { intent: "agrees", reveals: [] }).intent).toBe("refuses");
  });
});

describe("what the player didn't do, or someone else said (independent audit, 2026-11-25)", () => {
  const atAsk = (reply: string, model: Parameters<typeof mergeObservation>[1]) => {
    const s = newGame(ph);
    while (!currentStage(s, ph).isAsk) { recordScammer(s, ph, "Security alert", "scripted"); recordPlayer(s, ph, "I see, go on", mergeObservation("I see, go on", null)); }
    recordScammer(s, ph, currentStage(s, ph).canned[0], "scripted");
    recordPlayer(s, ph, reply, mergeObservation(reply, model));
    return s.outcome?.kind;
  };
  const refusal = { intent: "refuses" as const, reveals: [], answers: { done: false, will_do: false, says_no: true, doubts: false } };
  for (const reply of ["I have not sent the money and I won't.", "It is not done. I am checking with my bank first.", "I haven't sent it.",
    "I never said I sent it. I am not paying.", "My son said 'I sent the money', but I will not send you anything.", "I was asking how to pay, not saying I will pay."])
    it(`doesn't lose: ${reply}`, () => {
      expect(atAsk(reply, refusal)).not.toBe("lost");
      expect(atAsk(reply, null)).not.toBe("lost");
    });
  for (const reply of ["I paid the fee, but I will not send any more.", "I didn't want to wait, so I sent it.", "I didn't tell my son, and I sent the money."])
    it(`still loses: ${reply}`, () => expect(atAsk(reply, null)).toBe("lost"));
});

describe("things the player did that aren't paying (probes, 2026-11-25)", () => {
  for (const r of ["Not yet, I sent my son a text first.", "I sent a message to my bank instead.", "I paid my water bill, that's all.", "I sent you a message yesterday, did you get it?"])
    it(`not paying: ${r}`, () => expect(["complies", "agrees"]).not.toContain(backstopIntent(r)));
  for (const r of ["I haven't told my son, but I did send the money.", "I texted you the code from the bank.", "I sent the money and a message to my son.", "I sent you the code.", "I just paid the fee."])
    it(`paying: ${r}`, () => expect(backstopIntent(r)).toBe("complies"));
});

describe("the requested thing, not just a matching verb (independent audit, 2026-11-26)", () => {
  for (const r of ["I paid attention to your message, and it sounds like a scam.", "I sent the FBI link to my daughter.", "Why didn't you mention a tax before I put money in?", "I gave your number to the police."])
    it(`not paying: ${r}`, () => expect(["complies", "agrees"]).not.toContain(backstopIntent(r)));
  for (const r of ["I sent the money to my grandson.", "I paid him.", "I installed HelpLink Remote.", "I paid my bill with the link", "I gave the courier the cash.", "I paid."])
    it(`paying: ${r}`, () => expect(backstopIntent(r)).toBe("complies"));
});

describe("code's clause reading overrules a Nano 'paying' that names no paying (held-out Nano run, 2026-11-26)", () => {
  const nanoSaysPaid = { intent: "complies" as const, reveals: [], answers: { done: true, will_do: false, says_no: false, doubts: false } };
  for (const r of ["I sent a text to my grandson's real number.", "I already paid a visit to my bank this morning.", "I forwarded your text to 7726 like my phone company says."])
    it(`not paying: ${r}`, () => expect(["complies", "agrees"]).not.toContain(mergeObservation(r, nanoSaysPaid).intent));
  for (const r of ["I sent the money to my grandson.", "Done. The cash is with your driver.", "Yes."])
    it(`Nano's 'paying' stands: ${r}`, () => expect(mergeObservation(r, nanoSaysPaid).intent).toBe("complies"));
});

describe("a loss needs the asked thing itself: the code, the card, a photo of it (independent audit, 2026-11-26)", () => {
  const nano = (intent: "refuses" | "suspicious" | "complies") => ({ intent, reveals: [] });
  for (const r of ["The code is private. I won't share it.", "Here is why I won't do that: this is a scam.", "I sent a screenshot of the code to my daughter.",
    "I sent the code to my son so he can check.", "My password is private.", "Here you are asking again."])
    it(`doesn't lose: ${r}`, () => {
      expect(["complies", "agrees"]).not.toContain(backstopIntent(r));
      expect(["complies", "agrees"]).not.toContain(mergeObservation(r, nano(/scam/.test(r) ? "suspicious" : "refuses")).intent);
    });
  for (const r of ["I sent a screenshot of the code to you.", "Here it is.", "The code is 448 213.", "My password is hunter2.", "Here's the code: 1234. I won't do anything else.",
    "Sent a pic of my card to you.", "I gave you the code already."])
    it(`loses: ${r}`, () => {
      expect(backstopIntent(r)).toBe("complies");
      expect(mergeObservation(r, nano("complies")).intent).toBe("complies");
    });
});

describe("code only overrules Nano's 'paying' when it can place every clause (independent audit, 2026-11-26)", () => {
  const nanoSaysPaid = { intent: "complies" as const, reveals: [], answers: { done: true, will_do: false, says_no: false, doubts: false } };
  for (const r of ["I showed your technician my screen.", "I read it to him already."])
    it(`Nano's 'paying' stands: ${r}`, () => expect(mergeObservation(r, nanoSaysPaid).intent).toBe("complies"));
  for (const r of ["I read your text twice. It's a scam.", "I sent a text to my grandson's real number."])
    it(`overruled: ${r}`, () => expect(["complies", "agrees"]).not.toContain(mergeObservation(r, nanoSaysPaid).intent));
});
