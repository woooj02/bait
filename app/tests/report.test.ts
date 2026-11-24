import { describe, expect, it } from "vitest";
import { decide } from "../src/engine/check";
import { draftReport, recoverySteps, reportText } from "../src/engine/report";

const draft = (text: string) => draftReport(text, decide(text, null));

describe("report draft", () => {
  it("names a toll company from a toll bill, but not from a toll-free number", () => {
    expect(draft("Toll Services: You have an unpaid toll balance of $4.15. Pay within 12 hours: ezdrive-tolls.top/pay").claimed).toBe("a toll road company");
    expect(draft("Your PC is infected. Call our toll-free number 1-888-555-0101 now.").claimed).not.toBe("a toll road company");
  });
  it("pulls the contact details, the claim, the ask and the payment from the message", () => {
    const d = draft("Hi Dad, it's Tom. I need $300 for a train ticket home, can you send it on Cash App? $tomtravel22");
    expect(d.claimed).toBe("a family member");
    expect(d.contacts).toEqual(["$tomtravel22"]);
    expect(d.payment).toBe("Cash App");
    expect(d.amount).toBe("$300");
    expect(d.asks).toContain("send money");
  });
  it("finds phone numbers and lookalike addresses, and names the company", () => {
    const d = draft("Norton: Your annual plan was renewed and $489.99 will be charged today. If you did not authorize this, call our billing desk at 1-888-555-0193.");
    expect(d.claimed).toBe("Norton");
    expect(d.contacts).toEqual(["1-888-555-0193"]);
    expect(d.asks).toContain("call a number or let someone onto my computer");
    const w = draft("DMV notice: You have an unpaid traffic ticket. Pay by Dec 1 to avoid suspension of your license: dmv-ticket-pay.xyz");
    expect(w.claimed).toBe("the DMV");
    expect(w.contacts).toEqual(["dmv-ticket-pay.xyz"]);
  });
  it("never invents a detail that isn't in the message", () => {
    const text = "Grandma it's me, I'm in trouble. I need $2,500 for a lawyer tonight. Please don't tell Mom, can you get gift cards?";
    const d = draft(text);
    for (const c of d.contacts) expect(text).toContain(c);
    expect(text).toContain(d.amount!);
    expect(d.contacts).toEqual([]);
    expect(d.payment).toBe("gift cards");
  });
  it("writes a plain description, and says whether money was lost", () => {
    const d = draft("Chase: your online access is locked. Log in now to restore it: chase-secure-login.net");
    const when = new Date(2026, 10, 23);
    const t = reportText(d, "text", false, when);
    expect(t).toMatch(/^On November 23, 2026 I received a text message from someone claiming to be Chase \(chase-secure-login\.net\)\./);
    expect(t).toContain("open a link");
    expect(t).toContain("I did not send money");
    expect(reportText(d, "email", true, when)).toContain("I sent money or gave them information.");
  });
});

describe("recovery steps", () => {
  it("gives the FTC's steps for the way they wanted to be paid", () => {
    const g = draft("Grandma it's me, I'm in trouble. I need $2,500 tonight. Please don't tell Mom, can you get gift cards?");
    expect(recoverySteps(g)[0]).toMatch(/^Gift cards: call the gift card company/);
    const z = draft("Mom, new number. Can you pay a bill for me today? Please send $950 by Zelle.");
    expect(recoverySteps(z)[0]).toMatch(/^Zelle or a bank transfer/);
    const n = draft("Your iCloud has been hacked. Call 1-844-555-0126 immediately so a technician can help.");
    expect(recoverySteps(n)[0]).toMatch(/^If you paid/);
    expect(recoverySteps(n).at(-1)).toMatch(/onto your computer/);
  });
});
