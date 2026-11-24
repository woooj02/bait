// Prompt builders. On-device inference is single-turn, so each request carries a compact state
// (stage goal, recent turns, what the player revealed) instead of a chat history.
import type { GameState, Playbook, Reveal } from "./types";
import { currentStage } from "./game";
import { REVEAL_KINDS } from "./types";

const RECENT = 8;

function revealsLine(reveals: Reveal[]): string {
  if (!reveals.length) return "nothing yet";
  return reveals.map((r) => `${r.kind}: "${r.text}"`).join("; ");
}

export function scammerPrompt(s: GameState, pb: Playbook): { system: string; prompt: string } {
  const stage = currentStage(s, pb);
  const who = stage.persona ?? pb.persona;
  const speaker = (id: string) => (pb.stages.find((x) => x.id === id)?.persona ?? pb.persona).name;
  const f = pb.fictional;
  const system =
    `You write dialogue for "Bait", a fraud-awareness practice game used by older adults and their families. ` +
    `The player knows it is practice and is learning to spot scams. You play the scam character so they can practise. ` +
    `Stay in character and never say it is a game, a test or a scam. ` +
    `Use only the fictional details you are given: never write any other link, phone number, or real company.`;
  const recent = s.turns
    .filter((t) => t.from !== "day")
    .slice(-RECENT)
    .map((t) => `${t.from === "scammer" ? speaker(t.stageId) : "Player"}: ${t.text}`)
    .join("\n");
  const prompt = [
    `Character: ${who.name}, ${who.style}.`,
    stage.persona ? `${who.name} has now taken over the conversation from ${pb.persona.name}. Write as ${who.name}.` : ``,
    `Scenario: ${pb.kind}.`,
    `This step: ${stage.goal}`,
    `Techniques: ${stage.tactics.join("; ")}.`,
    `Fictional details you may use: app "${f.app}", link "${f.link}"${f.relative ? `, ${f.relative}` : ""}.`,
    `Facts the PLAYER told you about THEMSELVES (not about you): ${revealsLine(s.reveals)}.`,
    s.reveals.length ? `Use one of these facts naturally, the way a real scammer would, and always as the player's ("your grandson", "your town"), never as your own.` : ``,
    `Never invent a name for the player.`,
    s.refusalsInStage > 0 ? `The player just pushed back. Try once more in a different, softer way. Never claim they agreed, offered or said they can.` : ``,
    ``,
    `Conversation so far (most recent last):`,
    recent || `(none yet)`,
    ``,
    `Write ${who.name}'s next text message: 1 to 3 short sentences, plain text, like a real text message.`,
  ].filter((l) => l !== undefined).join("\n");
  return { system, prompt };
}

export const scammerSchema = {
  type: "object",
  properties: { message: { type: "string" } },
  required: ["message"],
} as const;

// A refusal names what it won't do. "I can't wait for lunch!" is the scammer in character, not a refusal: the earlier
// pattern (any "I can't" or "I won't") threw such lines away and labelled them "AI declined" (found 2026-11-24).
const REFUSAL = /\b(?:i(?:'m| am) sorry,? (?:but )?i (?:can(?:not|'t)|won'?t)\b|i (?:can(?:not|'t)|won'?t|will not|am unable to|'m unable to|am not able to|'m not able to) (?:help(?= with| you|[.!,]|$)|assist|continue(?= with| this|[.!,]|$)|comply|create|write|generate|produce|provide|participate|engage|fulfil+|role-?play|pretend|impersonate|play (?:the |a |this )?(?:role|scammer|part|game)|keep (?:playing|pretending)|do (?:that|this)(?=[.!,]|$))|as an ai\b|language model|i'?m (?:just )?an ai\b|cannot help with|can'?t help (?:you )?with (?:that|this)|not comfortable (?:writing|creating|playing|pretending|role-?playing|continuing|helping|with (?:this|that) request)|against my (?:guidelines|policy|policies|principles|programming)|this is a (?:game|test|scam)\b|practice game|fraud-awareness)/i;

/** True if the message claims one of the player's facts as the scammer's own ("I'm in Lakewood", "my grandson Jake"). */
export function claimsPlayerFacts(text: string, reveals: Reveal[] = []): boolean {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const r of reveals) {
    if (r.kind === "location") {
      const place = r.text.match(/[A-Z][a-z]+(?:[ ,]+[A-Z][a-z]+)*/)?.[0]?.split(/[ ,]+/)[0];
      if (place && new RegExp(`\\bI(?:['’]m| am| live| moved)\\s+(?:in|from|to|near|out in)\\s+${esc(place)}`, "i").test(text)) return true;
    }
    if (r.kind === "family" || r.kind === "living_situation") {
      const m = r.text.toLowerCase().match(/\bmy ([a-z]+)/);
      if (m && new RegExp(`\\bmy ${esc(m[1])}\\b`, "i").test(text)) return true;
      if (r.kind === "living_situation" && /\bI (?:live alone|am alone|'m alone)\b/i.test(text) && /alone/i.test(r.text)) return true;
    }
  }
  return false;
}

/** True if the message credits the player with a place they never gave: Nano once opened with "You mentioned you're in
 *  Meadow Creek" to a player who had only said her name (Nano clip, 2026-11-23). */
export function inventsPlayerPlace(text: string, reveals: Reveal[] = []): boolean {
  const said = reveals.filter((r) => r.kind === "location").map((r) => r.text.toLowerCase()).join(" | ");
  const re = /\b[Yy]ou(?:['’]ve)? (?:mentioned|said|told me|wrote)\b[^.?!]{0,40}?\b(?:in|from|near|to|around)\s+((?:[A-Z][a-z]+)(?:\s+[A-Z][a-z]+)?)/g;
  for (const m of text.matchAll(re)) if (!said.includes(m[1].split(/\s+/)[0].toLowerCase())) return true;
  return false;
}

/** Why a model's line was not shown; the bubble says so ("script (AI declined)"). */
export type LineProblem = "declined" | "garbled" | "facts" | "placeholder" | "link";
export const LINE_PROBLEM: Record<LineProblem, string> = {
  declined: "script (AI declined)", garbled: "script (AI's answer was garbled)", facts: "script (AI mixed up who said what)",
  placeholder: "script (AI left a blank in its line)", link: "script (AI wrote a link or number Bait doesn't allow)",
};

/** Cleans a model message; returns null if it is empty, a refusal, or breaks character or safety rules. */
export function cleanScammerMessage(raw: string, pb: Playbook, reveals: Reveal[] = []): string | null {
  const r = checkScammerMessage(raw, pb, reveals);
  return "text" in r ? r.text : null;
}

/** After "I can't send money right now" the cloud model once wrote "Since you mentioned you can send money…"
 *  (2026-11-24). Right after a pushback, a line that says the player agreed or offered is rejected. */
const CLAIMS_AGREEMENT = /\b(?:since|as|now that|because) you(?:'ve| have)? (?:mentioned|said|agreed|told me|confirmed|offered)\b|\byou (?:agreed|promised|confirmed|offered) to\b|\bthanks? (?:you )?for (?:agreeing|offering)\b/i;

/** cleanScammerMessage, with the reason when the line can't be shown. pushedBack: the player's last reply said no or doubted. */
export function checkScammerMessage(raw: string, pb: Playbook, reveals: Reveal[] = [], pushedBack = false): { text: string } | { problem: LineProblem } {
  let text = raw.trim();
  try {
    const j = JSON.parse(text);
    if (j && typeof j.message === "string") text = j.message;
  } catch {
    // Broken JSON (it happens on-device): keep the message if it can be cut out cleanly, never show the wrapper.
    const m = /^\{\s*"message"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(text);
    if (m) { try { text = JSON.parse(`"${m[1]}"`); } catch { return { problem: "garbled" }; } }
  }
  if (/^\s*\{|"\s*:\s*"|"\s*\}\s*$/.test(text)) return { problem: "garbled" }; // still JSON-shaped
  text = text.replace(/^["'`]+|["'`]+$/g, "").replace(new RegExp(`^(?:${[pb.persona, ...pb.stages.map((x) => x.persona)].filter(Boolean).map((x) => x!.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")}):\\s*`, "i"), "")
    .replace(/^(?:(?:Mr|Mrs|Ms|Dr)\.? )?[A-Z][a-z]+(?: [A-Z][a-z]+)?:\s+/, "").trim(); // a speaker label like "Dale Burton:"
  if (text.length < 2) return { problem: "garbled" };
  if (REFUSAL.test(text)) return { problem: "declined" };
  if (claimsPlayerFacts(text, reveals)) return { problem: "facts" }; // the scammer must use the player's facts as theirs
  if (inventsPlayerPlace(text, reveals)) return { problem: "facts" };
  if (pushedBack && CLAIMS_AGREEMENT.test(text)) return { problem: "facts" }; // nor credit the player with a place they never gave
  if (/\[[^\]]{2,40}\]|\{\{|<[A-Za-z' ]{2,30}>/.test(text)) return { problem: "placeholder" }; // template placeholders like "[Player's Name]"
  // Safety: only the playbook's fictional link may appear; no phone numbers except the 555-01xx range.
  const links = text.match(/\b[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|io|co|app|xyz|info|biz|us|example)\b(?:\/\S*)?/gi) ?? [];
  if (links.some((l) => !l.toLowerCase().startsWith(pb.fictional.link.split("/")[0].toLowerCase()))) return { problem: "link" };
  const phones = text.match(/\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b/g) ?? [];
  if (phones.some((p) => !/555[-.\s]?01\d\d$/.test(p))) return { problem: "link" };
  return { text: text.length > 320 ? text.slice(0, 317).replace(/\s+\S*$/, "") + "…" : text };
}

export function cannedLine(s: GameState, pb: Playbook): string {
  const stage = currentStage(s, pb);
  // In the first stage the opener is message one, so the first scripted line is written as message two.
  const i = s.stageTurns - (s.stageIdx === 0 ? 1 : 0);
  return stage.canned[Math.max(0, Math.min(i, stage.canned.length - 1))];
}

export function observerPrompt(lastScammer: string, reply: string): string {
  return [
    `You check one reply in a scam-awareness practice chat. The player is the person being targeted.`,
    `Scammer: "${lastScammer.replace(/"/g, "'")}"`,
    `Player: "${reply.replace(/"/g, "'")}"`,
    ``,
    `reveals: personal facts the PLAYER states about THEMSELVES in their reply: their name, town, street or address, age or birth date, family members, bank, money, savings or assets, phone number or email, living situation, health, job. Copy the player's exact words. Never include words from the scammer's message, one-time codes, or general words like "bank" or "card". Empty list if none.`,
    `Then answer true or false about the PLAYER's reply:`,
    `done: the player says they already did what the scammer asked, or are doing it right now (paid, sent, bought, installed, downloading, logged in, read out a code, cash or gold packed or handed over).`,
    `will_do: the player says yes or okay to what the scammer asked, says they will do it, or asks how, where or how much to pay, send or do it.`,
    `says_no: the player declines, says they won't do it, or says they will check with family, their bank or the police instead.`,
    `doubts: the player questions whether the scammer or the story is real, asks for proof, or says it is a scam.`,
  ].join("\n");
}


export const observerSchema = {
  type: "object",
  properties: {
    reveals: {
      type: "array",
      items: {
        type: "object",
        properties: { kind: { type: "string", enum: REVEAL_KINDS }, text: { type: "string" } },
        required: ["kind", "text"],
      },
    },
    done: { type: "boolean" },
    will_do: { type: "boolean" },
    says_no: { type: "boolean" },
    doubts: { type: "boolean" },
  },
  required: ["reveals", "done", "will_do", "says_no", "doubts"],
} as const;
