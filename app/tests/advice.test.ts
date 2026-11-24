import { describe, expect, it } from "vitest";
import { decide } from "../src/engine/check";
import { ADVICE, adviceFor } from "../src/engine/advice";
import { answerFacts, QUESTIONS } from "../src/engine/followup";
import { draftReport, reportText } from "../src/engine/report";

const check = (t: string) => decide(t, null);

describe("what to do, by kind of message", () => {
  it("gives every kind three steps and an FTC page", () => {
    for (const a of Object.values(ADVICE)) {
      expect(a.steps).toHaveLength(3);
      expect(a.sources.length).toBeGreaterThan(0);
      for (const s of a.sources) expect(s.url).toMatch(/^https:\/\/consumer\.ftc\.gov\//);
    }
  });

  it("tells a grandparent to call the relative, and a toll text to check the company's own site", () => {
    const relative = adviceFor(check("Hi Grandpa, it's me! I got a new number, so save this one."));
    expect(relative.steps.join(" ")).toMatch(/number you already have/);
    expect(relative.sources[0].url).toMatch(/fake-emergencies/);
    const toll = adviceFor(check("Toll Services: You have an unpaid toll balance of $4.15. Pay within 12 hours: ezdrive-tolls.top/pay"));
    expect(toll.steps.join(" ")).toMatch(/company's own app or website/);
  });

  it("never tells someone who got a code to do anything with the code but keep it", () => {
    const code = adviceFor(check("Your verification code is 482913. Don't share it with anyone."));
    expect(code.steps[0]).toMatch(/^Never give the code to anyone/);
  });
});

describe("answers in the fraud report", () => {
  it("adds a line only for answers that point to a scam", () => {
    expect(answerFacts({ usual_number: "no", wants_money: "yes" })).toEqual([
      "It did not come from the number I have saved for my family member.",
      "They asked me for money, or to buy or send something.",
    ]);
    expect(answerFacts({ usual_number: "yes", wants_money: "no", expected: "unsure" })).toEqual([]);
  });

  it("has a report line for every answer that raises the score by 2 or more", () => {
    for (const q of Object.values(QUESTIONS).flat())
      for (const [reply, e] of Object.entries(q.answers)) if (e.points >= 2) expect(e.report, `${q.id} ${reply}`).toBeTruthy();
  });

  it("puts the answers into the description, after what the message itself shows", () => {
    const text = "Hi Grandpa, it's me! I got a new number, so save this one.";
    const t = reportText(draftReport(text, check(text)), "text", false, new Date(2026, 10, 23), answerFacts({ usual_number: "no", wants_money: "yes" }));
    expect(t).toBe("On November 23, 2026 I received a text message from someone claiming to be a family member. "
      + "It did not come from the number I have saved for my family member. They asked me for money, or to buy or send something. "
      + "I did not send money or give them any information.");
  });
});
