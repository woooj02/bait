import { describe, expect, it } from "vitest";
import wrong from "../src/content/wrong-number.json";
import phantom from "../src/content/phantom-hacker.json";
import grandchild from "../src/content/grandchild.json";
import { asPlaybook, playbookProblems } from "../src/engine/playbook";
import { checkScammerMessage } from "../src/engine/prompts";
import { encodeDrill, decodeDrill } from "../src/engine/share";
import { assembleDrill } from "../src/engine/drill";
import { hostsIn, hostOf, isFictionalHost } from "../src/engine/hosts";

const ph = asPlaybook(phantom);
const say = (text: string) => checkScammerMessage(JSON.stringify({ message: text }), ph);

describe("addresses in scammer lines (independent audit, 2026-11-25)", () => {
  it("finds every host, whatever its ending", () => {
    expect(hostsIn("Go to helplink-remote.example.evil.com now")).toEqual(["helplink-remote.example.evil.com"]);
    expect(hostsIn("Try VERIFY-NOW.DEV or https://www.bank-help.co.uk/login")).toEqual(["verify-now.dev", "bank-help.co.uk"]);
    expect(hostsIn("Email help@secure-check.io today")).toEqual(["secure-check.io"]);
    expect(hostsIn("Thank you.Please call back at 3.5 p.m. Mr.Smith said e.g. it's fine")).toEqual([]);
  });
  it("accepts only the scenario's own made-up address", () => {
    expect(say("Please open helplink-remote.example to finish.")).toHaveProperty("text");
    expect(say("Please open HelpLink-Remote.example/fix to finish.")).toHaveProperty("text");
    for (const bad of ["helplink-remote.example.evil.com", "verify-now.dev", "helplink-remote.examples", "evil.com/helplink-remote.example", "x.helplink-remote.example"])
      expect(say(`Please visit ${bad} to finish.`), bad).toHaveProperty("problem", "link");
  });
  it("fictional links use the reserved .example ending", () => {
    for (const pb of [wrong, phantom, grandchild]) expect(isFictionalHost(hostOf(pb.fictional.link))).toBe(true);
    expect(isFictionalHost("quickcash.com")).toBe(false);
    expect(isFictionalHost("quickcash.example.com")).toBe(false);
  });
});

describe("playbook structure is checked field by field (independent audit, 2026-11-25)", () => {
  it("bundled scenarios pass", () => { for (const pb of [wrong, phantom, grandchild]) expect(playbookProblems(pb)).toEqual([]); });
  it("rejects wrong types anywhere inside", () => {
    const cases: ((o: any) => void)[] = [
      (o) => { o.stages[0].canned[0] = 123; }, (o) => { o.tips[0].text = 123; }, (o) => { o.flags[0].explain = {}; },
      (o) => { o.stages[1].minTurns = "2"; }, (o) => { o.stages[1].tactics = "be nice"; }, (o) => { o.stages[0].isAsk = "yes"; },
      (o) => { o.persona = { name: 5, style: "x" }; }, (o) => { o.fictional.link = "aurextrade.com/join"; }, (o) => { o.stages[0].canned = []; },
      (o) => { o.sources = [{ name: "x", url: "javascript:alert(1)" }]; }, (o) => { o.stages[0].canned[0] = "x".repeat(401); },
    ];
    for (const change of cases) { const o = structuredClone(wrong); change(o); expect(playbookProblems(o).length, change.toString()).toBeGreaterThan(0); }
  });
  it("a shared drill with wrong types is refused on decoding", async () => {
    const o = structuredClone(wrong) as any;
    o.stages[0].canned[0] = 123; o.tips[0].text = 123; o.flags[0].explain = {};
    await expect(decodeDrill(await encodeDrill(o))).rejects.toThrow();
  });
  it("a shared drill keeps only the fields a drill is made of", async () => {
    const o = { ...structuredClone(wrong), privateMessage: true, extra: "<script>" } as any;
    const pb = await decodeDrill(await encodeDrill(o));
    expect(pb).not.toHaveProperty("extra");
    expect(pb.privateMessage).toBeUndefined();
  });
  it("a generated drill's real-looking link becomes a made-up .example one, everywhere it was used", () => {
    const o = structuredClone(wrong) as any;
    const outline = { ...o, fictional: { app: "QuickCash", link: "QuickCash.com/start", relative: "" }, opener: "Hi! Join me at quickcash.com/start" };
    const plan = { stages: o.stages.map((s: any) => ({ ...s })) };
    const lines = { stages: o.stages.map((s: any) => ({ id: s.id, tactics: s.tactics, canned: s.canned.map((c: string, i: number) => (i ? c : `${c} See QUICKCASH.COM.`).replace(/aurextrade\.example/gi, "quickcash.com")) })) };
    const built = assembleDrill(outline, plan, lines) as any;
    expect(hostOf(built.fictional.link)).toBe("quickcash.example");
    expect(hostsIn([built.opener, ...built.stages.flatMap((s: any) => s.canned)].join(" ")).every((h) => h === "quickcash.example")).toBe(true);
  });
});
