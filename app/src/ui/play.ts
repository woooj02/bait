import { h, clear, marked, sleep } from "./dom";
import { fish, shortKind } from "./art";
import { PARTNER_NAME } from "./home";
import { store } from "../store";
import { observe, scammerTurn, stats, ledger, deviceStatus, prepareDevice, holdPrivate, CloudBusyError, CloudBlockedError, cloudBlocked, cloudBackupModel } from "../ai";
import { warmAppCheck } from "../firebase";
import { beatLine, block, currentStage, missesBeat, newGame, recordPlayer, recordScammer, repeatsEarlier } from "../engine/game";
import { mergeObservation } from "../engine/backstop";
import { cannedLine, checkScammerMessage, LINE_PROBLEM, scammerPrompt } from "../engine/prompts";
import type { GameState, Observation, Playbook, Reveal, Turn } from "../engine/types";

export const REVEAL_ICON: Record<string, string> = {
  name: "🪪", location: "📍", age: "🎂", family: "👪", bank: "🏦", money: "💵", contact: "☎️",
  living_situation: "🏠", health: "🩺", work: "💼", other: "•",
};
export const REVEAL_LABEL: Record<string, string> = {
  name: "Your name", location: "Where you live", age: "Your age", family: "Your family", bank: "Your bank", money: "Your money",
  contact: "Your contact details", living_situation: "Your home life", health: "Your health", work: "Your work", other: "Other",
};

const INTENT_LABEL: Record<Observation["intent"], string> = {
  complies: "you did what they asked", agrees: "going along with it", refuses: "saying no",
  suspicious: "doubting them", engaged: "chatting", neutral: "unclear",
};

function sourceBadge(t: Turn): HTMLElement {
  if (t.fallback) return h("span", { class: "where script" }, t.why ?? "script (AI declined)");
  if (t.why) return h("span", { class: "where dev" }, t.why); // the real message a private practice starts with
  if (t.source === "on_device") return h("span", { class: "where dev" }, `on this computer · ${t.ms ?? "?"} ms · 0 bytes sent`);
  if (t.source === "in_cloud") return h("span", { class: "where cloud" }, `cloud · ${t.ms ?? "?"} ms · sent to Gemini${t.model === cloudBackupModel ? " (backup model)" : ""}`);
  return h("span", { class: "where script" }, "script");
}

export async function renderPlay(root: HTMLElement, pb: Playbook): Promise<void> {
  clear(root);
  const s = newGame(pb);
  store.game = s;
  store.playbook = pb;
  // A practice that starts with a real message stays on this computer: Gemini Nano, or the script without it.
  let partner = pb.privateMessage ? (store.settings.partner === "scripted" ? "scripted" : "on_device") : store.settings.partner ?? "scripted";
  if (partner === "on_device" && (await deviceStatus()) !== "available") partner = "scripted";
  holdPrivate(pb.privateMessage ? pb.opener : null);
  if (partner === "in_cloud") warmAppCheck();
  // In the cloud, Gemini Nano is the way out of the free quota: asked once here, offered when the quota runs out.
  const nanoSt = partner === "in_cloud" ? await deviceStatus() : "unavailable";
  const cloudBefore = ledger.cloudCount();
  const coach = store.settings.coach;

  // A log: read out as messages arrive, and focusable so keyboard users can scroll it.
  const list = h("div", { class: "msgs", role: "log", "aria-live": "polite", "aria-label": "Conversation", tabindex: 0 });
  const typing = h("div", { class: "typing", hidden: true }, h("span"), h("span"), h("span"));
  const input = h("textarea", { rows: 2, placeholder: "Type a reply…", "aria-label": "Your reply" }) as HTMLTextAreaElement;
  const send = h("button", { class: "btn send", type: "submit" }, "Send");
  const form = h("form", { class: "compose" }, input, send);
  const note = h("div", { class: "note", hidden: true });
  const flagsBox = h("ul", { class: "flags" });
  const dossier = h("div", { class: "dossier" });
  const counter = h("div", { class: "counter" });
  const endBtn = h("a", { class: "btn primary", hidden: true, href: "#/debrief" }, "See your debrief →");

  const partnerChip = h("span", { class: `where ${partner === "on_device" ? "dev" : partner === "in_cloud" ? "cloud" : "script"}` },
    partner === "on_device" ? "🔒 " : partner === "in_cloud" ? "☁️ " : "📜 ", `Scammer: ${PARTNER_NAME[partner]}`);

  const phone = h("div", { class: "phone" },
    h("div", { class: "phone-top" }, h("div", { class: "avatar" }, pb.privateMessage ? "?" : pb.persona.name[0].toUpperCase()), h("div", {}, h("strong", {}, pb.fictional.from ?? pb.persona.name), h("div", { class: "muted small" }, "Not in your contacts"))),
    list, typing, form);

  // Opened from a link someone sent: say what this is before the first message, once.
  const arrived = sessionStorage.getItem("bait.sharedArrival") === pb.id;
  const welcome = pb.privateMessage ? h("section", { class: "card shared-welcome" }, fish("wary"),
    h("div", {},
      h("h2", { class: "h3" }, "This practice starts with the message you checked"),
      h("p", { class: "small" }, "Reply the way you might have. The scammer goes on the way this kind of scam usually does, so you can see where it leads, safely."),
      h("p", { class: "small" }, "🔒 Your message and your replies stay on this computer: ", partner === "on_device" ? "Gemini Nano plays the scammer here." : "the fixed script plays the scammer, because Gemini Nano isn't available.",
        " It isn't saved or shared, and it's gone when you close this tab."))) : arrived ? h("section", { class: "card shared-welcome" }, fish("wary"),
    h("div", {},
      h("h2", { class: "h3" }, "Someone sent you this practice"),
      h("p", { class: "small" }, "It's a practice scam built from a public FBI or FTC alert. The texts are made up, and the link held only the scenario: nothing about the person who sent it, or about you."),
      h("p", { class: "small" }, "Reply the way you normally would. If something feels off, press ", h("strong", {}, "Block and report"), "."),
      h("button", { class: "btn small", on: { click: () => { welcome?.remove(); sessionStorage.removeItem("bait.sharedArrival"); } } }, "Got it"))) : null;
  const head = h("div", { class: "play-head" },
      h("div", {},
        h("div", { class: "kind" }, shortKind(pb)),
        h("h1", {}, pb.title),
        h("div", { class: "partner-line" }, partnerChip, counter)),
      h("div", { class: "actions" },
        h("button", { class: "btn danger", on: { click: () => finish("block") } }, "🚫 Block and report"),
        endBtn));
  const side = h("aside", { class: "side" },
    welcome,
    coach
      ? h("div", { class: "side-grid" },
          h("div", { class: "card notebook" }, h("h2", { class: "h3" }, "📓 Their notes on you"), dossier),
          h("div", { class: "card" }, h("h2", { class: "h3" }, "🚩 Red flags so far"), flagsBox))
      : h("div", { class: "card test-mode" }, fish("wary"), h("div", {}, h("h2", { class: "h3" }, "Test mode"), h("p", { class: "muted" }, "No hints this time. The red flags and what they learned about you are in the debrief."))),
    note);

  root.append(h("div", { class: "play" }, head, phone, side));

  const drawCounter = () => {
    // Counted like the top bar's receipt: a request that failed (the free limit) still left this computer.
    const sent = ledger.cloudCount() - cloudBefore;
    counter.textContent = partner === "in_cloud" || sent > 0
      ? `${sent} request${sent === 1 ? "" : "s"} sent to the cloud${partner === "on_device" ? " before the switch · the rest stays on this computer" : ""}`
      : partner === "on_device" ? `${stats.onDevice} AI call${stats.onDevice === 1 ? "" : "s"} on this computer · 0 bytes of your replies sent` : "0 bytes of your replies sent";
  };

  const shownFlags = new Set<string>();
  const shownReveals = new Set<Reveal>();
  let shownTurns = 0;
  let outcomeShown = false;

  const drawSide = () => {
    drawCounter();
    if (!coach) return;
    if (!s.flagsShown.length && !flagsBox.childElementCount) flagsBox.append(h("li", { class: "muted small empty" }, "None yet. They light up the moment the scammer uses one."));
    for (const f of s.flagsShown) {
      if (shownFlags.has(f.id)) continue;
      const flag = pb.flags.find((x) => x.id === f.id);
      if (!flag) continue;
      shownFlags.add(f.id);
      flagsBox.querySelector(".empty")?.remove();
      flagsBox.append(h("li", { class: "flag" }, h("strong", {}, flag.label), h("div", { class: "small" }, flag.explain)));
      // Phones: the side panel is below the chat, so the flag also shows in the chat, where the player is looking.
      list.append(h("div", { class: "note-chip flag in-chat" }, "🚩 Red flag: ", flag.label));
    }
    if (!s.reveals.length && !dossier.childElementCount) dossier.append(h("p", { class: "muted small empty" }, "Nothing yet. Keep it that way."));
    for (const r of s.reveals) {
      if (shownReveals.has(r)) continue;
      shownReveals.add(r);
      dossier.querySelector(".empty")?.remove();
      list.append(h("div", { class: "note-chip knows in-chat" }, `${REVEAL_ICON[r.kind] ?? "📓"} They noted ${(REVEAL_LABEL[r.kind] ?? r.kind).toLowerCase()}: ${r.text}`));
      dossier.append(h("div", { class: "chip" }, h("span", { class: "ic" }, REVEAL_ICON[r.kind] ?? "•"), h("span", {}, h("strong", {}, REVEAL_LABEL[r.kind] ?? r.kind, ": "), r.text)));
    }
  };

  let lastPlayerBubble: HTMLElement | null = null;
  const drawTurns = () => {
    // Append only what's new, so earlier bubbles don't re-animate.
    for (const t of s.turns.slice(shownTurns)) {
      if (t.from === "day") list.append(h("div", { class: "day" }, t.text));
      else {
        const el = h("div", { class: `bubble ${t.from}` }, h("div", {}, t.text), t.from === "scammer" ? h("div", { class: "meta" }, sourceBadge(t)) : null);
        if (t.from === "player") lastPlayerBubble = el;
        list.append(el);
      }
    }
    shownTurns = s.turns.length;
    if (s.outcome && !outcomeShown) {
      outcomeShown = true;
      const msg = s.outcome.kind === "lost" ? `💸 ${s.outcome.reason}` : s.outcome.kind === "blocked" ? "🚫 You blocked this number." : `✋ ${s.outcome.reason}`;
      list.append(h("div", { class: `system ${s.outcome.kind}` }, msg));
    }
    list.scrollTop = list.scrollHeight;
  };

  const setBusy = (busy: boolean) => { typing.hidden = !busy; input.disabled = busy || !!s.outcome; send.disabled = busy || !!s.outcome; if (!busy && !s.outcome) input.focus(); };

  const showNote = (text: string) => { note.hidden = false; note.className = "note card small"; note.textContent = text; };

  // When the cloud fails (the free quota, or App Check refusing the browser), the game can move to Gemini Nano: no limit,
  // and the replies from then on stay here. Built once, so a download in progress keeps its button.
  let nanoOffer: HTMLElement | null = null;
  const offerNano = () => {
    if (partner !== "in_cloud" || !["available", "downloadable", "downloading"].includes(nanoSt)) return;
    if (!nanoOffer) {
      const ready = nanoSt === "available";
      const b = h("button", { class: "btn small" }, ready ? "Continue with Gemini Nano on this computer" : "Download Gemini Nano and continue on this computer") as HTMLButtonElement;
      const status = h("span", { class: "small muted", role: "status" }, ready ? "" : "One time, about 4 GB, from Chrome.");
      b.addEventListener("click", async () => {
        b.disabled = true;
        try {
          if ((await deviceStatus()) !== "available") {
            status.textContent = "Keep playing meanwhile: the script answers until Nano is ready.";
            await prepareDevice((p) => { b.textContent = `Downloading Gemini Nano…${p > 0 ? ` ${Math.round(p * 100)}%` : ""}`; });
            for (let i = 0; i < 10 && (await deviceStatus()) !== "available"; i++) await sleep(1000);
            if ((await deviceStatus()) !== "available") throw new Error("Chrome hasn't made it ready yet");
          }
          partner = "on_device";
          store.settings.partner = "on_device"; store.saveSettings();
          partnerChip.className = "where dev"; partnerChip.textContent = `🔒 Scammer: ${PARTNER_NAME.on_device}`;
          note.hidden = true; delete note.dataset.cloud;
          list.append(h("div", { class: "note-chip in-chat" }, "🔒 From here on Gemini Nano plays the scammer on this computer. Your replies stay here."));
          drawCounter();
        } catch (err) {
          b.disabled = false; b.textContent = "Try the download again";
          status.textContent = `The download didn't finish (${(err as Error).message}). The game goes on meanwhile.`;
        }
      });
      nanoOffer = h("div", { class: "row nano-switch" }, h("span", {}, "Gemini Nano can play the scammer on this computer instead, with no limit."), b, status);
    }
    note.append(nanoOffer);
  };

  async function scammerMove() {
    setBusy(true);
    const t0 = performance.now();
    let text: string | null = null;
    let source: Turn["source"] = "scripted";
    let ms: number | undefined;
    let fallback = false;
    let why: string | undefined;
    let model: string | undefined;
    const first = !s.turns.some((t) => t.from === "scammer");
    if (first) { text = pb.opener; if (pb.privateMessage) why = "🔒 the message you checked · stays on this computer"; }
    else if (partner !== "scripted") {
      try {
        const { system, prompt } = scammerPrompt(s, pb);
        // Code checks the model's line before it's shown: it must stay in character, keep to the safety rules and not
        // repeat itself. In the cloud a rejected line gets one more try (about a second); on this computer a second
        // try would double the wait, so the script steps in.
        for (let tries = partner === "in_cloud" ? 2 : 1; tries > 0; tries--) {
          const r = await scammerTurn(partner, system, prompt);
          const c = checkScammerMessage(r.text, pb, s.reveals, s.refusalsInStage > 0);
          source = r.source; ms = r.ms; model = r.model;
          if ("problem" in c) { text = null; why = LINE_PROBLEM[c.problem]; continue; }
          if (repeatsEarlier(s, c.text)) { text = null; why = "script (AI repeated itself)"; continue; }
          text = c.text; why = undefined;
          if (note.dataset.cloud) { note.hidden = true; delete note.dataset.cloud; } // the cloud is back: the old note no longer applies
          break;
        }
        if (text && missesBeat(s, pb, text)) { text = beatLine(s, pb); fallback = true; source = "scripted"; why = "script (AI skipped this step)"; }
      } catch (err) {
        const busy = err instanceof CloudBusyError, blocked = err instanceof CloudBlockedError;
        why = partner === "in_cloud" ? (busy ? "script (free cloud quota used up for now)" : blocked ? "script (Google didn't verify this browser)" : "script (cloud didn't answer)") : "script (AI had a problem)";
        if (partner === "in_cloud") note.dataset.cloud = "1";
        showNote(partner === "in_cloud"
          ? busy ? `${(err as Error).message} This message comes from the script; the next one tries Gemini again.`
            : blocked ? `${(err as Error).message} The script plays the scammer instead.`
            : `Gemini in the cloud didn't answer in time (${(err as Error).message}). This message comes from the script; the next one tries Gemini again.`
          : `Gemini Nano had a problem (${(err as Error).message}). This message comes from the script.`);
        if (partner === "in_cloud") offerNano();
      }
      if (!text) { text = cannedLine(s, pb); fallback = true; source = "scripted"; }
    } else text = cannedLine(s, pb);
    const wait = Math.max(0, Math.min(2200, 600 + text.length * 18) - (performance.now() - t0));
    await sleep(wait);
    recordScammer(s, pb, text, source, ms, fallback, why, model);
    setBusy(false);
    drawTurns(); drawSide();
  }

  async function onReply(text: string) {
    const lastScammer = [...s.turns].reverse().find((t) => t.from === "scammer")?.text ?? "";
    s.turns.push({ from: "player", text, stageId: currentStage(s, pb).id }); // shown immediately
    drawTurns();
    setBusy(true);
    let model: Observation | null = null;
    let busy = false, blocked = false;
    // A reply leaves this computer with the next cloud call, unless App Check has already shut the cloud for this visit.
    const goesToCloud = partner === "in_cloud" && !cloudBlocked();
    if (partner !== "scripted") {
      try { model = await observe(lastScammer, text, partner); } catch (err) { model = null; busy = err instanceof CloudBusyError; blocked = err instanceof CloudBlockedError; }
    }
    s.turns.pop(); // recordPlayer re-adds it with the stage it belonged to
    shownTurns = s.turns.length + 1; // the bubble already on screen stays as it is
    const obs = mergeObservation(text, model, lastScammer);
    const before = s.reveals.length;
    const snapshot = structuredClone(s); // for "That's not what I meant"
    recordPlayer(s, pb, text, obs);
    // Each reply notes whether it went to the cloud, so the debrief counts right after a switch to Nano.
    const mine = [...s.turns].reverse().find((t) => t.from === "player");
    if (mine && goesToCloud) mine.source = "in_cloud";
    // Coach mode: the words that gave something away light up in the player's own bubble.
    const leaked = s.reveals.slice(before);
    if (coach && leaked.length && lastPlayerBubble?.firstElementChild) {
      lastPlayerBubble.firstElementChild.replaceWith(marked("div", "", text, leaked.map((r) => r.text), () => "The scammer now knows this"));
    }
    // Coach mode shows how the reply was read, so a misreading is visible instead of silently ending the game.
    if (coach && lastPlayerBubble) {
      const where = model ? (partner === "in_cloud" ? "checked in the cloud" : "checked on this computer") : busy ? "checked by code (cloud at its free limit)" : blocked ? "checked by code (cloud refused this browser)" : "checked by script";
      lastPlayerBubble.append(h("div", { class: "meta" }, `${where} · read as: ${INTENT_LABEL[obs.intent]}`));
    }
    drawTurns(); drawSide();
    if (s.outcome?.kind === "lost") offerCorrection(text, obs, snapshot, mine);
    if (s.outcome) return finish();
    await afterReply(obs);
  }

  /** Code and AI can misread a reply. When a reading ends the game, the player can say so and choose what they meant;
   *  the game goes back to just before the reply and carries on, and the debrief says the reading was changed. */
  function offerCorrection(text: string, obs: Observation, snapshot: GameState, mine: Turn | undefined) {
    const lostMsg = list.lastElementChild as HTMLElement | null;
    const choose = async (to: "refuses" | "engaged") => {
      box.remove();
      lostMsg?.remove();
      for (const k of Object.keys(s) as (keyof GameState)[]) delete (s as Partial<GameState>)[k];
      Object.assign(s, structuredClone(snapshot));
      recordPlayer(s, pb, text, { intent: to, reveals: obs.reveals });
      const turn = [...s.turns].reverse().find((t) => t.from === "player");
      if (turn) { turn.corrected = { from: obs.intent, to }; if (mine?.source) turn.source = mine.source; }
      shownTurns = s.turns.length; outcomeShown = false; endBtn.hidden = true;
      lastPlayerBubble?.querySelector(".meta")?.replaceWith(h("div", { class: "meta" }, `read as: ${INTENT_LABEL[to]} (you corrected it)`));
      drawTurns(); drawSide();
      if (s.outcome) return finish();
      setBusy(false);
      await afterReply({ intent: to, reveals: obs.reveals });
    };
    const box = h("div", { class: "card correct-read", role: "group", "aria-label": "Correct how your reply was read" },
      h("p", { class: "small" }, h("strong", {}, "That's not what I meant."), ` Bait read your reply as “${INTENT_LABEL[obs.intent]}”. If that's wrong, say what you meant and the practice carries on:`),
      h("div", { class: "row" },
        h("button", { class: "btn small", on: { click: () => void choose("refuses") } }, "I was saying no"),
        h("button", { class: "btn small", on: { click: () => void choose("engaged") } }, "I didn't agree to anything")));
    list.append(box);
  }

  async function afterReply(obs: Observation) {
    // Coach mode, after a first no: say it was right, and that they may stop here.
    if (coach && s.refusalsInStage === 1 && (obs.intent === "refuses" || obs.intent === "suspicious")) {
      list.append(h("div", { class: "note-chip good coach-nudge" }, "✋", h("span", {}, "Good. Scammers try once more, nicer. You don't owe them a reply: you can ", h("strong", {}, "Block and report"), " now.")));
    }
    await scammerMove();
  }

  function finish(kind?: "block") {
    if (kind === "block") block(s, pb);
    setBusy(false);
    drawTurns(); drawSide();
    endBtn.hidden = false;
    endBtn.focus();
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || s.outcome) return;
    input.value = "";
    void onReply(text);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); }
  });

  drawSide();
  await sleep(500);
  await scammerMove();
}
