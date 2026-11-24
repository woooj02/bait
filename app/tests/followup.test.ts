import { describe, expect, it } from "vitest";
import { decide } from "../src/engine/check";
import { asksAtOnce, asksQuestions, candidates, contextOf, levelOf, messageScore, nextQuestion, totalScore, typeFor, type Reply } from "../src/engine/followup";

const check = (t: string) => decide(t, null);
const ids = (t: string) => candidates(check(t)).map((q) => q.id);

describe("how likely a message is a scam", () => {
  it("matches the checker's verdicts: no sign is low, one weak sign is possible, a strong one is likely", () => {
    expect(levelOf(messageScore(check("Want to walk the dog together tomorrow at 8?")))).toBe(0);
    expect(levelOf(messageScore(check("Hi, is this Margaret? Sorry to bother you.")))).toBe(1);
    expect(levelOf(messageScore(check("I accidentally sent you $500 on Cash App, could you please send it back?")))).toBe(2);
  });

  it("gives a clear scam its answer at once, with no questions", () => {
    const r = check("Grandma it's me, I need bail money. Please don't tell Mom, can you get gift cards?");
    expect(levelOf(messageScore(r))).toBe(3);
    expect(asksQuestions(r)).toBe(false);
    expect(nextQuestion(r, {})).toBeNull();
  });

  it("asks what only the reader knows, and an answer can raise the score but never lower it", () => {
    const r = check("Hi Mom, I got a new number, save this one!");
    expect(contextOf(r)).toBe("relative");
    const base = messageScore(r);
    expect(nextQuestion(r, {})?.id).toBe("usual_number");
    expect(totalScore(r, { usual_number: "no" })).toBe(base + 3);
    for (const a of ["yes", "no", "unsure"] as Reply[]) expect(totalScore(r, { usual_number: a })).toBeGreaterThanOrEqual(base);
  });

  it("asks a relative about money only when it isn't from their usual number", () => {
    const r = check("Hi Grandpa, it's me! Can you call me tonight?");
    expect(nextQuestion(r, { usual_number: "no" })?.id).toBe("wants_money");
    expect(nextQuestion(r, { usual_number: "yes" })?.id).toBe("keep_secret");
  });

  it("skips a question the message already answers", () => {
    expect(ids("Grandma it's me, please don't tell Mom")).not.toContain("keep_secret");
    expect(ids("Hey it's Jake, new number. Can you send $200 for a bus ticket?")).not.toContain("wants_money");
  });

  it("stops after three questions, or once it's clear", () => {
    const r = check("Hello, is this David? We met at the conference last month.");
    expect(contextOf(r)).toBe("stranger");
    expect(nextQuestion(r, { know_them: "no", money_talk: "yes" })).toBeNull(); // 1 + 1 + 3 = 5: very likely
    expect(nextQuestion(r, { know_them: "yes", money_talk: "no", asks_pay: "no" })).toBeNull();
  });

  it("picks questions that fit the kind of message", () => {
    expect(contextOf(check("Your verification code is 482913. Don't share it with anyone."))).toBe("code");
    expect(contextOf(check("We are hiring! Work from home and earn $800 a day."))).toBe("job");
    expect(contextOf(check("Congratulations! You've won a $1,000 gift card. Claim now: rewards-claim.xyz/claim"))).toBe("prize");
    expect(contextOf(check("Toll Services: You have an unpaid toll balance of $6.99. Pay now: tolls-pay.top/pay"))).toBe("company");
    expect(contextOf(check("Church potluck is this Sunday after the 10am service."))).toBe("general");
    // Nano may call a stranger's "sent you $500 by mistake" a grandparent scam; the questions are a stranger's.
    expect(contextOf(decide("Hi, I accidentally sent you $500 on Cash App, could you please send it back?", { signs: [], scam_type: "grandparent" }))).toBe("stranger");
  });

  it("an unasked-for code is a warning, and someone asking for it is a scam", () => {
    const r = check("Your Google verification code is 739204. Do not share this code with anyone.");
    expect(levelOf(totalScore(r, { asked_code: "no" }))).toBe(2);
    expect(levelOf(totalScore(r, { asked_code: "no", wants_code: "yes" }))).toBe(3);
  });

  it("suggests a practice from the answers when the message itself showed no sign", () => {
    expect(typeFor(check("Hi Mom, I got a new number, save this one!"))).toBe("grandparent");
  });
});

describe("when to ask", () => {
  it("asks at once about a warning sign, an unasked-for code or a relative's new number, and otherwise waits", () => {
    expect(asksAtOnce(check("Hi, is this Margaret? Sorry to bother you."))).toBe(true);
    expect(asksAtOnce(check("Your verification code is 482913. Don't share it with anyone."))).toBe(true);
    expect(asksAtOnce(check("Hi Grandpa, it's me! I got a new number, save this one."))).toBe(true);
    expect(asksAtOnce(check("Hi Mom, landed safely! Will call you tonight after dinner."))).toBe(false);
    expect(asksQuestions(check("Hi Mom, landed safely! Will call you tonight after dinner."))).toBe(true);
    expect(asksAtOnce(check("Grandma it's me, please don't tell Mom, can you get gift cards?"))).toBe(false);
  });
});

describe("code messages", () => {
  it("get only their own two questions", () => {
    expect(ids("Your verification code is 482913. Don't share it with anyone.")).toEqual(["asked_code", "wants_code"]);
  });
});

describe("a giveaway is a prize (set 7: neither Nano nor code saw a sign in it)", () => {
  it("asks whether you entered, and 'no' makes it likely", () => {
    const r = check("Congratulations, your number was drawn in the national cash giveaway! Reply with your full name and address to claim your $5,000.");
    expect(contextOf(r)).toBe("prize");
    expect(nextQuestion(r, {})?.id).toBe("entered");
    expect(levelOf(totalScore(r, { entered: "no" }))).toBe(2);
  });
});
