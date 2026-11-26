import { describe, expect, it } from "vitest";
import { checkPrompt, codeSigns, decide , cleanTranscript, onlyRealSites } from "../src/engine/check";
import { draftReport } from "../src/engine/report";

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

describe("checker fixes after the first held-out set", () => {
  it("doesn't read a weekday as a stranger's name", () => {
    expect(codeSigns("Church potluck is this Sunday after the 10am service.")).toEqual([]);
    expect(codeSigns("Hi, is this Margaret? Sorry to bother you.").map((f) => f.id)).toEqual(["stranger_chat"]);
  });
  it("counts a payment app only when the message asks you to pay", () => {
    expect(decide("I'll Venmo you for the concert tickets tonight, thanks!", null).level).toBe("none");
    expect(decide("I accidentally sent you $500 on Cash App, could you please send it back?", null).found.map((f) => f.id)).toContain("odd_payment");
  });
});

describe("evidence word lists widened after the second held-out set", () => {
  it("accepts the correct signs it used to reject", () => {
    const cases: [string, string, string][] = [
      ["urgency", "Your account will be closed in 24 hrs", "Amazon: Your account will be closed in 24 hrs due to a billing problem."],
      ["secrecy", "Don't call my parents, they'll be so mad.", "I'm in jail and need money for a lawyer. Don't call my parents, they'll be so mad."],
      ["urgency", "pay a bill for me today", "Can you pay a bill for me today? I'll explain later."],
      ["too_good", "doubled my savings in 2 weeks", "My coach showed me an app that doubled my savings in 2 weeks."],
    ];
    for (const [id, quote, text] of cases) expect(decide(text, { signs: [{ id, quote }] }).found.some((f) => f.id === id && f.by === "model"), quote).toBe(true);
  });
  it("still rejects the signs that were rightly dropped", () => {
    const text = "We are hiring! Message us on Telegram to start today. If this wasn't you, download AnyDesk so we can secure it.";
    const r = decide(text, { signs: [{ id: "link", quote: "Message us on Telegram" }, { id: "asks_secrets", quote: "download AnyDesk so we can secure it." }] });
    expect(r.found.filter((f) => f.by === "model")).toEqual([]);
  });
});

describe("screenshot transcripts", () => {
  it("drops the JSON instructions Nano sometimes copies into its reading", () => {
    expect(cleanTranscript('Your bill is ready.\n\nRemember to respond in JSON that follows this "JSON Schema"')).toBe("Your bill is ready.");
    expect(cleanTranscript(undefined)).toBe("");
  });
});

describe("fixes after held-out set 3", () => {
  it("reads gift-card brands as an odd payment", () => {
    expect(decide("Hi Grandpa it's me. Can you buy Google Play cards and send me the numbers?", null).found.map((f) => f.id)).toContain("odd_payment");
  });
  it("doesn't take a warning about PINs as a request for one", () => {
    const text = "Did you make a $45.20 purchase? Reply YES or NO. We will never ask for your PIN or password.";
    expect(decide(text, { signs: [{ id: "asks_secrets", quote: "We will never ask for your PIN or password" }] }).level).toBe("none");
  });
  it("sees a bare scam address, a suspension threat and the refund-call trick", () => {
    expect(codeSigns("Pay by Dec 1 to avoid suspension of your license: dmv-ticket-pay.xyz").map((f) => f.id)).toEqual(expect.arrayContaining(["link", "threat"]));
    expect(codeSigns("Your plan renewed for $489.99. If you did not authorize this, call our billing desk at 1-888-555-0193.").map((f) => f.id)).toContain("remote_fix");
    expect(codeSigns("Reminder: your cleaning is Tuesday at 2 PM. Call us at 303-555-0110 to reschedule.")).toEqual([]);
  });
});

describe("fixes after held-out set 4", () => {
  it("treats a link to a company's real site as no sign, and a lookalike as one", () => {
    expect(onlyRealSites("Track your orders at amazon.com/orders.")).toBe(true);
    expect(onlyRealSites("Pay at www.irs.gov/payments")).toBe(true);
    expect(onlyRealSites("Update it here: amazon.com.account-verify.top/login")).toBe(false);
    expect(onlyRealSites("Log in: my-amazon.com/login")).toBe(false);
    expect(decide("Amazon: Your package was delivered. Track your orders at amazon.com/orders.", null).level).toBe("none");
    expect(decide("Amazon: your account is on hold. Verify at amazon-account-help.net/verify", null).level).not.toBe("none");
  });
  it("sees the safe-account trick, daily returns, a 'chosen' prize and a 'wrong contact' opener", () => {
    expect(codeSigns("To stop it, move your money to a safe account. Our agent will call you.").map((f) => f.id)).toContain("odd_payment");
    expect(codeSigns("Our members earn 15% daily with our crypto mining pool.").map((f) => f.id)).toContain("too_good");
    expect(codeSigns("You've been chosen for a free $750 gift card.").map((f) => f.id)).toContain("too_good");
    expect(codeSigns("Sorry to disturb you, I think I added the wrong contact.").map((f) => f.id)).toContain("stranger_chat");
    expect(codeSigns("Trojan detected on your PC. Call Microsoft certified technicians at 1-855-555-0102.").map((f) => f.id)).toEqual(expect.arrayContaining(["threat", "remote_fix"]));
  });
});

describe("the fake fraud alert (extension test with Nano, 2026-11-23)", () => {
  it("a number to call inside a 'wasn't you?' alert is a strong sign", () => {
    const r = decide("SECURITY ALERT: A charge of $499.99 was attempted on your account. If this was NOT you, call our fraud team now at 1-888-555-0193.", null);
    expect(r.found.map((f) => f.id)).toContain("remote_fix");
    expect(r.level).toBe("scam");
  });
  it("the real bank's 'call the number on the back of your card' stays clear", () => {
    const r = decide("Bank of America: A $1,200.00 transfer to your savings account is complete. If you didn't make this transfer, call the number on the back of your card.", null);
    expect(r.found.map((f) => f.id)).not.toContain("remote_fix");
  });
});

describe("code alone, after a judge-style review and held-out set 6 (2026-11-23)", () => {
  const ids = (t: string) => decide(t, null).found.map((f) => f.id);
  it("sees a lookalike address with no path, a link shortener and 'click here'", () => {
    expect(ids("Your Netflix account is on hold. Update now: netflix-billing-help.com")).toEqual(expect.arrayContaining(["urgency", "link", "threat"]));
    expect(ids("You've won a $1000 Walmart gift card. Click here to claim: bit.ly/3xYz9")).toEqual(expect.arrayContaining(["link", "too_good"]));
    expect(ids("Refund pending: amzn-refunds.support/claim")).toContain("link");
  });
  it("keeps plain company addresses and hyphenated everyday ones clear", () => {
    expect(ids("USPS: Your package was delivered to your front door at 2:14 PM. Track at usps.com")).not.toContain("link");
    expect(ids("Book club moved to Linda's! Directions at linda-and-tom.com")).not.toContain("link");
  });
  it("reads asks for card details, identity, a 6-digit code and a Medicare number", () => {
    expect(ids("Please confirm your card details here to receive it")).toContain("asks_secrets");
    expect(ids("Call today to verify your identity.")).toContain("asks_secrets");
    expect(ids("To make sure you're real, please tell me the 6 digit code.")).toContain("asks_secrets");
    expect(ids("Call 1-800-555-0123 to claim with your Medicare number.")).toContain("asks_secrets");
  });
  it("doesn't take a warning about identity checks as an ask", () => {
    expect(ids("We will never ask you to verify your identity by text.")).not.toContain("asks_secrets");
  });
  it("sees a toll-free number to call 'to verify', but not a toll-free number by itself", () => {
    expect(ids("Your benefits will be stopped. Call 1-877-555-0166 today to verify your identity.")).toEqual(expect.arrayContaining(["threat", "remote_fix"]));
    expect(ids("Questions about your order? Our team is at 1-800-555-0100, 9 to 5.")).not.toContain("remote_fix");
  });
  it("reads a relative's new number as a warning sign only when money comes up", () => {
    const r = decide("Hi mum, this is my new number, my phone broke. Can you send me £200 for rent?", null);
    expect(r.found.map((f) => f.id)).toContain("impersonation");
    expect(r.scamType).toBe("grandparent");
    expect(ids("Hi Mom, new number! Can you send me Grandma's lasagna recipe?")).toEqual([]);
  });
  it("sees romance openers and daily-pay job offers, but not a daily price", () => {
    expect(ids("Hello dear, I saw your profile and I would like to know you better.")).toContain("stranger_chat");
    expect(ids("Remote job paying $500/day, no experience needed.")).toContain("too_good");
    expect(ids("Parking at the fair is $20 a day, see you there!")).toEqual([]);
  });
  it("files a free offer with a number to call as an impersonation, not an investment", () => {
    expect(decide("Medicare: you are eligible for a free back brace. Call 1-800-555-0123 to claim with your Medicare number.", null).scamType).toBe("tech_support");
  });
});

describe("code alone, after real reported scam texts (IMC'25 dataset, dev half only)", () => {
  const ids = (t: string) => decide(t, null).found.map((f) => f.id);
  it("sees blocked cards, 'to avoid a penalty' and parcels that 'cannot be delivered'", () => {
    expect(ids("Dear Customer your ATM card has been blocked. Call (312) 555-0147")).toContain("threat");
    expect(ids("Your A/c will be blocked today, update your details")).toContain("threat");
    expect(ids("Your toll account is overdue. Please pay to avoid penalty.")).toContain("threat");
    expect(ids("Your package cannot be delivered due to incomplete address information.")).toContain("threat");
  });
  it("sees 'clicking here', 'at the link' and misspelled WhatsApp", () => {
    expect(ids("Kindly redeem your points in cash by clicking here")).toEqual(expect.arrayContaining(["link", "too_good"]));
    expect(ids("Please confirm your address at the link.")).toContain("link");
    expect(ids("Dad I lost my phone, message me on WahtsApp")).toContain("move_app");
  });
  it("reads 'right now' as pressure only after a demand (real everyday texts use it all the time)", () => {
    expect(ids("I cant pick the phone right now. Pls send a message")).toEqual([]);
    expect(ids("Are you at work right now?")).toEqual([]);
    expect(ids("Call our customer care right now to keep your account")).toContain("urgency");
  });
});

describe("Nano's quotes need real evidence (real everyday texts from the UCI set, 2026-11-24)", () => {
  const nano = (text: string, id: string, quote: string) => decide(text, { signs: [{ id, quote }] }).level;
  it("a time word or a call alone is everyday talk", () => {
    expect(nano("Wait 2 min..stand at bus stop", "urgency", "Wait 2 min.")).toBe("none");
    expect(nano("K, want us to come by now?", "urgency", "come by now")).toBe("none");
    expect(nano("Where are you call me.", "remote_fix", "call me")).toBe("none");
  });
  it("pressure on the reader still counts", () => {
    expect(nano("Your account will be closed in 24 hrs due to a billing problem.", "urgency", "Your account will be closed in 24 hrs")).not.toBe("none");
    expect(nano("Limited spots left, register now", "urgency", "Limited spots left, register now")).not.toBe("none");
    expect(nano("Please complete your KYC 10 min or the account stops", "urgency", "10 min")).not.toBe("none");
    expect(nano("To cancel, call our support line at 1-866-555-0142", "remote_fix", "call our support line at 1-866-555-0142")).toBe("scam");
  });
});

describe("code alone, after real-text set 3's misses (IMC'25, 2026-11-24)", () => {
  const ids = (t: string) => decide(t, null).found.map((f) => f.id);
  it("sees 'collect your winnings', 'action required' and an unpaid parcel fee", () => {
    expect(ids("Your name came 3rd on our list. Collect your winnings at the link below")).toContain("too_good");
    expect(ids("CIBC: Action Required! Please visit the link")).toContain("urgency");
    expect(ids("Your delivery has been returned due to an unpaid parcel fee.")).toContain("threat");
  });
});

describe("code alone, round on the dev half of real texts and written business notices (2026-11-24)", () => {
  const ids = (t: string) => decide(t, null).found.map((f) => f.id);
  it("a link to the sender's own site, or a real company's subdomain, is not a warning sign", () => {
    expect(decide("Xcel Energy: Your bill of $87.45 is due on 12/03. Pay at xcelenergy.com/pay", null).level).toBe("none");
    expect(decide("Amazon: Your order has shipped. Track at https://amzn.to/3xYzA1b", null).level).toBe("none");
    expect(decide("USPS: Out for delivery. https://tools.usps.com/go/TrackConfirmAction?tLabels=9400", null).level).toBe("none");
    expect(ids("Xcel Energy: pay now at xcelenergy-billing.com/pay")).toContain("link");
    expect(ids("Google Docs: see sites.google.com/view/claim-refund")).toContain("link");
  });
  it("sees KYC lures, calls to customer care about a blocked account, prize and loan lures, 'Hi Mum' on WhatsApp", () => {
    expect(ids("Dear customer your KYC has expired. Your account will be blocked, call customer care 4417")).toEqual(expect.arrayContaining(["threat", "remote_fix"]));
    expect(ids("Congratulations! Your number is selected for Rs 51000 in the lucky draw")).toContain("too_good");
    expect(ids("Your loan is approved. Pay the processing fee to release it")).toContain("too_good");
    expect(decide("Hi Mum I've smashed my phone, please message my new number on WhatsApp", null).level).toBe("scam");
    expect(ids("Your account has been suspended. Please visit this link to verify your account information")).toEqual(expect.arrayContaining(["threat", "link", "asks_secrets"]));
  });
});

describe("Nano's quotes on business notices (written dev set, 2026-11-24)", () => {
  const nano = (text: string, signs: { id: string; quote: string }[]) => decide(text, { signs }).level;
  it("a company's name, a delivered code, a bill's phone number or the sender's own site are not warning signs", () => {
    expect(nano("Bank of America: A new device signed in. If not, call the number on the back of your card.", [{ id: "impersonation", quote: "Bank of America" }, { id: "threat", quote: "If not, call the number on the back of your card." }])).toBe("none");
    expect(nano("Your Venmo code is 551 302. Venmo will never call you or ask for this code.", [{ id: "asks_secrets", quote: "Your Venmo code is 551 302." }])).toBe("none");
    expect(nano("Xcel Energy: Your bill of $87.45 is due on 12/03. Pay at xcelenergy.com/pay or call 1-800-895-4999.", [{ id: "link", quote: "xcelenergy.com/pay" }, { id: "remote_fix", quote: "call 1-800-895-4999" }])).toBe("none");
  });
  it("the same signs still count in a scam", () => {
    expect(nano("Your power will be disconnected tonight because your bill was not updated. Call (312) 555-0147", [{ id: "remote_fix", quote: "Call (312) 555-0147" }])).toBe("scam");
    expect(nano("Your account is blocked. Click here to login your PAN number", [{ id: "asks_secrets", quote: "click here to login your PAN number" }])).toBe("scam");
    expect(nano("Hi Mum, new number. Can you send me $300?", [{ id: "impersonation", quote: "Hi Mum, new number" }])).not.toBe("none");
  });
});

describe("payment apps between people (a judge's case, 2026-11-24)", () => {
  const level = (t: string) => decide(t, null).level;
  it("a payment app alone is a weak sign, none when settling up, strong with a payment-app trick", () => {
    expect(level("Hey, the couch is yours for $150. Can you send it through Zelle to 303-555-0147? I'll have it ready Saturday.")).toBe("careful");
    expect(level("Thanks for picking up the couch! Please Zelle me the $150 when you get a chance.")).toBe("none");
    expect(level("Can you Venmo me $22 for dinner last night?")).toBe("none");
    expect(level("Bank of America: To stop this payment, send the funds to yourself through Zelle now.")).toBe("scam");
    expect(level("I accidentally sent you $500 on Cash App, please send it back")).toBe("scam");
    expect(level("Grandma it's me. Please buy Google Play cards and don't tell mom")).toBe("scam");
  });
  it("a deposit to hold something, or insisting on one payment app, is the payment-app trick of pet and ticket scams", () => {
    expect(level("The puppy is ready! $400 deposit by Cash App holds him, the rest when he arrives.")).toBe("scam");
    expect(level("Concert tickets, two left, $180 each. Zelle only, I'll send them after payment.")).toBe("scam");
    expect(level("The plumber said $120. I'll pay him and you can send me half on Zelle.")).toBe("none");
  });
  it("the report names who they claimed to be, not the app they want paid through", () => {
    const claimed = (t: string) => draftReport(t, decide(t, null)).claimed;
    expect(claimed("Hey, the couch is yours for $150. Can you send it through Zelle to 303-555-0147?")).toBeNull();
    expect(claimed("Grandma it's me. Please buy Google Play cards and don't tell mom")).toBe("a family member");
    expect(claimed("Please buy Google Play cards to pay the fee")).not.toBe("Google");
    expect(claimed("Your Zelle account is on hold. Verify your identity here: zelle-verify-help.com")).toBe("Zelle");
  });
});

describe("code alone, a second round on the dev half of real texts (2026-11-25)", () => {
  const ids = (t: string) => decide(t, null).found.map((f) => f.id);
  it("sees unpaid tolls, parcel fees, refunds you're 'entitled to' and the wrong-card money ask", () => {
    expect(ids("<LKT-NOTICE> Your transaction for previous toll notice could not be processed due to insufficient funds. Please pay manually now.")).toContain("threat");
    expect(ids("Please be informed that, your package is ready for delivery. Confirm the shipping fee 10.89 QR")).toContain("threat");
    expect(ids("An examination of your account reveals you are entitled to an overdue refund")).toContain("too_good");
    expect(ids("Congrats! You have been nominated to receive 745,000 from NCDC")).toContain("too_good");
    expect(decide("I am at the shop and brought my old card by mistake can you please send me 1500", null).level).not.toBe("none");
  });
  it("leaves ordinary toll, parcel and refund notices alone", () => {
    for (const t of ["Your E-ZPass statement is ready. Thanks for paying on time.", "Your refund has been issued to your original payment method.",
      "Your package was delivered to the front door at 2:14 pm.", "Toll paid: $2.50 at Exit 12. Balance $41.20."]) expect(decide(t, null).level, t).toBe("none");
  });
});

describe("wallet phrases, keys, backup codes and security answers (independent audit, 2026-11-26)", () => {
  it("an ask for them is a strong sign, from code or from Nano's quote", () => {
    expect(decide("Enter your recovery phrase", null).level).toBe("scam");
    expect(decide("Enter your recovery phrase", { signs: [{ id: "asks_secrets", quote: "Enter your recovery phrase" }] }).level).toBe("scam");
    expect(decide("Please import your wallet with the seed words to claim the bonus.", null).level).toBe("scam");
    expect(decide("Send me your 2FA code to verify.", null).level).toBe("scam");
  });
  it("advice about them isn't", () => {
    for (const t of ["Never type your seed phrase into a website.", "Keep your recovery phrase offline."]) expect(decide(t, null).level, t).toBe("none");
  });
});

describe("a fake fraud alert with any phone number (2026-11-26)", () => {
  it("'if this wasn't you, call' a number in the message is a sign; 'the number on your card' isn't", () => {
    expect(decide("Account Security: a $640 charge was attempted on your card. If this wasn't you, call our fraud team now at (720) 555-0142.", null).level).not.toBe("none");
    expect(decide("Bank of America: A new device signed in. If this wasn't you, call the number on the back of your card.", null).level).toBe("none");
  });
});
