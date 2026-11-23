import { describe, expect, it } from "vitest";
import { checkPrompt, codeSigns, decide } from "../src/engine/check";

describe("message checker", () => {
  it("keeps a model's sign only when its quote is really in the message", () => {
    const text = "Hi, is this Margaret? Sorry, wrong number! You seem nice though.";
    const r = decide(text, { signs: [{ id: "stranger_chat", quote: "Sorry, wrong number!" }, { id: "odd_payment", quote: "send me gift cards" }], scam_type: "investment" });
    expect(r.found.map((f) => f.id)).toEqual(["stranger_chat"]);
    expect(r.found[0].by).toBe("model");
    expect(r.level).toBe("careful");
    expect(r.scamType).toBe("investment");
  });

  it("ignores sign ids outside the list and quotes too short to check", () => {
    const r = decide("Call me back", { signs: [{ id: "made_up", quote: "Call me" }, { id: "urgency", quote: "Ca" }] });
    expect(r.found).toEqual([]);
    expect(r.level).toBe("none");
    expect(r.scamType).toBe("none");
  });

  it("finds strong signs by code alone, with the matching words", () => {
    const r = decide("Grandma it's me, I need bail money. Please don't tell Mom, can you get gift cards?", null);
    expect(r.found.map((f) => f.id)).toEqual(expect.arrayContaining(["secrecy", "odd_payment"]));
    expect(r.found.find((f) => f.id === "odd_payment")?.quote.toLowerCase()).toBe("gift cards");
    expect(r.level).toBe("scam");
  });

  it("doesn't flag the everyday messages that look a little like scams", () => {
    for (const t of [
      "Your verification code is 482913. Don't share it with anyone. We will never ask for this code.",
      "I'll Venmo you for the concert tickets tonight, thanks for getting them!",
      "Reminder: Dr. Patel appointment tomorrow at 10:30 AM. Reply C to confirm or call the office to reschedule.",
    ]) expect(codeSigns(t), t).toEqual([]);
  });

  it("asks for a transcript when the message is a screenshot, and never sends one by itself", () => {
    expect(checkPrompt(null)).toMatch(/screenshot/);
    expect(checkPrompt(null)).not.toMatch(/MESSAGE:/);
    expect(checkPrompt("hello there")).toMatch(/MESSAGE:\nhello there$/);
  });
});

import { decodeDrill, encodeDrill, shareLink } from "../src/engine/share";
import wrong from "../src/content/wrong-number.json";
import type { Playbook } from "../src/engine/types";

describe("share links", () => {
  const drill = { ...(wrong as unknown as Playbook), id: "drill-abc123", generated: { fromAlert: "x", at: "now" } };

  it("carries a drill inside the link and brings it back intact", async () => {
    const link = await shareLink(drill, "https://bait.example");
    expect(link).toMatch(/^https:\/\/bait\.example\/#\/d\/[\w-]+$/);
    const back = await decodeDrill(link.split("#/d/")[1]);
    expect(back.title).toBe(drill.title);
    expect(back.stages.length).toBe(drill.stages.length);
    expect(back.id).toBe("drill-abc123");
  });

  it("links bundled scenarios by name", async () => {
    expect(await shareLink(wrong as unknown as Playbook, "https://bait.example")).toBe("https://bait.example/#/play/wrong-number");
  });

  it("refuses a tampered drill and never trusts its links", async () => {
    const bad = { ...drill, opener: "Call me at 303-867-5309 or visit realbank.com", sources: [{ name: "x", url: "javascript:alert(1)" }] };
    await expect(decodeDrill(await encodeDrill(bad as Playbook))).rejects.toThrow(/safety/);
    const ok = await decodeDrill(await encodeDrill({ ...drill, sources: [{ name: "x", url: "javascript:alert(1)" }] } as Playbook));
    expect(ok.sources).toEqual([{ name: "A drill someone shared with you", url: "#" }]);
    await expect(decodeDrill("not-a-real-link")).rejects.toThrow(/damaged/);
  });
});
