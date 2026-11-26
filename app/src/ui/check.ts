import { h, clear, marked } from "./dom";
import { tile } from "./art";
import { checkMessage, deviceStatus, ledger, prepareDevice } from "../ai";
import { cleanTranscript, decide, PRACTICE_FOR, SIGNS, type CheckResult } from "../engine/check";
import { store } from "../store";
import { keepMessagePractice, MESSAGE_PRACTICE_ID, practiceFromMessage } from "../engine/practice";
import { CHANNEL_LABEL, draftReport, FTC_SCAMMED, recoverySteps, reportText, type Channel } from "../engine/report";
import { adviceFor } from "../engine/advice";
import { answerFacts, asksAtOnce, asksQuestions, contextOf, LEVELS, levelOf, MAX_QUESTIONS, messageScore, nextQuestion, QUESTIONS, SURE, totalScore, typeFor, type Reply } from "../engine/followup";

const ext = (href: string, text: string) => h("a", { href, target: "_blank", rel: "noopener" }, text);

/** "Report it": the details a report asks for, filled in from the message and the person's answers on this computer,
 *  ready to paste. `setTold` adds what the answers tell; it leaves a description the person has edited alone. */
function reportCard(r: CheckResult, sure: boolean): { el: HTMLElement; setTold: (told: string[]) => void } {
  const d = draftReport(r.text, r);
  let channel: Channel = "text", lost = false, told: string[] = [], edited = false;
  const box = h("textarea", { rows: 4, class: "report-text", "aria-label": "Your report, ready to paste", on: { input: () => { edited = true; } } }) as HTMLTextAreaElement;
  const status = h("span", { class: "small muted", role: "status" });
  const forward = h("li", {});
  const recover = h("div", { class: "recover", hidden: true });
  const factList = h("dl", { class: "facts" });
  const drawFacts = () => {
    const facts: [string, string | null][] = [
      ["Their number, email or link", d.contacts.join(", ") || null],
      ["Who they said they were", d.claimed],
      ["What they asked for", d.asks.join("; ") || null],
      ["How they wanted to be paid", [d.amount, d.payment].filter(Boolean).join(" by ") || null],
      ["From your answers", told.join(" ") || null],
    ];
    clear(factList);
    factList.append(...facts.filter(([, v]) => v).flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v!)]));
  };
  const redraw = () => {
    box.value = reportText(d, channel, lost, new Date(), told); edited = false;
    clear(forward);
    forward.append(channel === "email"
      ? h("span", {}, "Forward the email to ", h("strong", {}, "reportphishing@apwg.org"), " (the Anti-Phishing Working Group).")
      : channel === "call" ? h("span", {}, "Block the number on your phone.")
      : h("span", {}, "Forward the message to ", h("strong", {}, "7726"), " (SPAM). It helps your phone company block the next one."));
    recover.hidden = !lost;
  };
  const sel = h("select", { "aria-label": "How it reached you", on: { change: (e) => { channel = (e.target as HTMLSelectElement).value as Channel; redraw(); } } },
    ...(Object.keys(CHANNEL_LABEL) as Channel[]).map((c) => h("option", { value: c }, CHANNEL_LABEL[c].replace(/^an? /, ""))));
  const lostBox = h("input", { type: "checkbox", on: { change: (e) => { lost = (e.target as HTMLInputElement).checked; redraw(); } } });
  recover.append(h("h3", {}, "If you already paid or shared something"),
    h("ul", { class: "tips" }, ...recoverySteps(d).map((s) => h("li", {}, s)), h("li", {}, h("span", {}, "Also report it to the FBI at ", ext("https://www.ic3.gov", "ic3.gov"), "."))),
    h("p", { class: "small muted" }, "Steps from the FTC: ", ext(FTC_SCAMMED, "What To Do if You Were Scammed"), "."));
  redraw(); drawFacts();
  const el = h("section", { class: "card report" },
    h("div", { class: "report-head" }, h("h2", {}, sure ? "Report it" : "If it turns out to be a scam, report it"), h("span", { class: "chip-time" }, "about 2 minutes")),
    h("p", { class: "small" }, "The FTC uses reports to build cases against scammers and to warn others. Bait filled in what it found in the message and your answers, here on this computer. Check it before you send it."),
    factList,
    h("div", { class: "row" }, h("label", { class: "inline" }, "It reached me as ", sel), h("label", { class: "inline" }, lostBox, " I sent money or gave them information")),
    box,
    h("div", { class: "row" }, h("button", { class: "btn small", on: { click: async () => {
      try { await navigator.clipboard.writeText(box.value); status.textContent = "Copied. Paste it into the report form."; }
      catch { box.select(); status.textContent = "Select the text above and copy it."; }
    } } }, "📋 Copy the report"), status),
    h("ol", { class: "report-steps" }, forward,
      h("li", {}, h("span", {}, "Report it at ", ext("https://reportfraud.ftc.gov", "ReportFraud.ftc.gov"), " and paste the description.")),
      h("li", {}, "Delete the message.")),
    recover);
  const setTold = (t: string[]) => {
    if (t.join("\n") === told.join("\n")) return;
    told = t; drawFacts();
    if (!edited) { box.value = reportText(d, channel, lost, new Date(), told); }
  };
  return { el, setTold };
}

const EXAMPLES = [
  { label: "A toll text", text: "Toll Services: You have an unpaid toll balance of $4.15. Pay within 12 hours to avoid a late fee: ezdrive-tolls.top/pay" },
  { label: "A late-night grandchild", text: "Grandma it's me, I'm in trouble and I lost my phone. I need $2,500 for a lawyer tonight. Please don't tell Mom, can you get gift cards?" },
  { label: "A sign-in code", text: "Your verification code is 482913. Don't share it with anyone. We will never ask for this code." },
  { label: "A new number", text: "Hi Grandpa, it's me! I got a new number, so save this one. I'll text you later ❤️" },
];

/** What the meter is based on, in words: "From 2 warning signs in the message and one of your answers." */
function basis(signs: number, told: number): string {
  const n = (k: number, one: string, many: string) => (k === 1 ? `one ${one}` : `${k} ${many}`);
  if (signs && told) return `From ${n(signs, "warning sign", "warning signs")} in the message and ${n(told, "of your answers", "of your answers")}.`;
  if (told) return `From ${n(told, "of your answers", "of your answers")}. The message's own words showed no warning sign.`;
  return signs ? `From ${n(signs, "warning sign", "warning signs")} in the message.` : "No warning signs in the message.";
}

type Shot = { mimeType: "image/png" | "image/jpeg"; data: string; url: string };

/** Any picture the browser can open becomes a PNG no larger than 1600 px: the on-device model takes PNG and JPEG. */
async function toPng(file: Blob): Promise<Shot> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  const url = c.toDataURL("image/png");
  return { mimeType: "image/png", data: url.split(",")[1], url };
}

/** The web app uses the defaults. The Chrome extension's side panel passes the selected text, checks it at once,
 *  drops the page heading, and links "practise" to the web app's bundled practice (never with the message). */
export interface CheckOptions { text?: string; autoCheck?: boolean; compact?: boolean; practiseBase?: string }

/** Measured on real texts (README, "What Gemini Nano adds"). On held-out set 4, of 23 scams code rated "Possible",
 *  Nano + code called 5 a scam; of 17 that code missed, it flagged only 1, so the "None found" offer claims no number. */
const NANO_ADDS = {
  possible: "On real scam texts that code rated “Possible”, Nano + code called about 1 in 5 “Likely a scam”.",
  codeMisses: "Code alone misses about 1 in 3 real scam texts.",
};

/** Measured, not hoped for: of 200 real scam texts in held-out sets 3 to 5 (README, "Real texts"), Bait found no sign
 *  in 59 with Gemini Nano and 70 with code alone. Shown with every "no signs" result. */
const MISSES = "How often Bait misses: on 200 real scam texts people reported, it found no warning sign in about 3 in 10 with Gemini Nano, and about 1 in 3 with code alone.";

export async function renderCheck(root: HTMLElement, opts: CheckOptions = {}): Promise<void> {
  clear(root);
  const [st, stImg] = await Promise.all([deviceStatus(), deviceStatus(true)]);
  const nano = st === "available";
  // Chrome often has Gemini Nano ready to download but not downloaded: say that, and offer the one-time download.
  const canGet = st === "downloadable" || st === "downloading";
  const why = canGet ? "Gemini Nano isn't downloaded yet" : "Gemini Nano isn't available in this browser";
  const canGetImg = stImg === "downloadable" || stImg === "downloading";
  let shot: Shot | null = null;

  // Offering Gemini Nano where it helps. Chrome says "downloadable" only on a computer that can run it, so the offer
  // is never a dead end. Once Nano is ready, the message already checked by code is checked again by Nano.
  let checked = false;
  let getNano: HTMLElement | null = null;
  let dl = { phase: st === "downloading" ? "chrome" : "idle", pct: -1, err: "" } as { phase: "idle" | "chrome" | "running" | "failed"; pct: number; err: string };
  const dlViews = new Set<() => void>();
  const drawDl = () => dlViews.forEach((f) => f());
  const startDownload = async () => {
    if (dl.phase === "running") return;
    dl = { phase: "running", pct: -1, err: "" }; drawDl();
    try {
      await prepareDevice((p) => { dl.pct = Math.round(p * 100); drawDl(); });
      // Chrome can take a moment to report the new model as ready.
      for (let i = 0; i < 10 && (await deviceStatus()) !== "available"; i++) await new Promise((r) => setTimeout(r, 1000));
      if ((await deviceStatus()) !== "available") throw new Error("Chrome hasn't made it ready yet");
      if (!area.isConnected) return; // the visitor moved on: their next check uses Nano
      await renderCheck(root, { ...opts, text: area.value, autoCheck: checked && !!area.value.trim() });
    } catch (err) {
      dl = { phase: "failed", pct: -1, err: (err as Error).message }; drawDl();
    }
  };
  /** A download button and its status line. Every copy on the page shows the same download. */
  const nanoButton = (label: string, primary = false) => {
    const b = h("button", { class: primary ? "btn primary" : "btn", on: { click: () => void startDownload() } }) as HTMLButtonElement;
    const note = h("span", { class: "small muted", role: "status" });
    const draw = () => {
      b.disabled = dl.phase === "running";
      b.textContent = dl.phase === "running" ? `Downloading Gemini Nano…${dl.pct > 0 ? ` ${dl.pct}%` : ""}`
        : dl.phase === "chrome" ? "Chrome is downloading Gemini Nano: show progress"
        : dl.phase === "failed" ? "Try the download again" : label;
      note.textContent = dl.phase === "running" ? (checked ? "Keep reading meanwhile. When Nano is ready, Bait checks this message again with it." : "Code still checks messages meanwhile.")
        : dl.phase === "failed" ? `The download didn't finish (${dl.err}). Code still checks messages meanwhile.`
        : "One time, about 4 GB, from Chrome. Best on Wi-Fi.";
    };
    dlViews.add(draw); draw();
    return h("div", { class: "row" }, b, note);
  };
  /** Shown instead of a file picker when screenshots need Nano. */
  const needNanoForShot = () => {
    clear(out);
    out.append(canGetImg
      ? h("div", { class: "get-nano" },
          h("p", { class: "small" }, h("strong", {}, "Reading a screenshot needs Gemini Nano on this computer. "), "Paste the words instead, or download Nano once and add the screenshot again. Either way nothing is sent."),
          nanoButton("Download Gemini Nano"))
      : h("p", { class: "error" }, "This browser can't read screenshots on this computer. Paste the words instead."));
  };

  const area = h("textarea", { rows: 6, class: "alert-text", "aria-label": "The message you received", placeholder: "Paste the text or email here…" }) as HTMLTextAreaElement;
  const thumb = h("div", { class: "thumb", hidden: true });
  const file = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp", hidden: true }) as HTMLInputElement;
  const out = h("div", { class: "check-out", "aria-live": "polite" });
  const btn = h("button", { class: "btn primary" }, nano ? "🔒 Check it on this computer" : "Check it");

  const setShot = async (f: Blob | null) => {
    shot = f ? await toPng(f) : null;
    clear(thumb);
    thumb.hidden = !shot;
    if (shot) thumb.append(h("img", { src: shot.url, alt: "Your screenshot" }), h("button", { class: "btn small", on: { click: () => void setShot(null) } }, "Remove"));
  };
  file.addEventListener("change", () => void setShot(file.files?.[0] ?? null));
  const pick = h("button", { class: "btn small", disabled: stImg !== "available" && !canGetImg, on: { click: () => stImg === "available" ? file.click() : needNanoForShot() } }, "📷 Add a screenshot");
  // Pasting a screenshot anywhere on this page attaches it. The listener goes when the page does.
  const stop = new AbortController();
  addEventListener("hashchange", () => stop.abort(), { once: true });
  document.addEventListener("paste", (e) => {
    const items = [...(e.clipboardData?.items ?? [])];
    const img = items.find((i) => i.type.startsWith("image/"));
    if (img && stImg === "available") { e.preventDefault(); void setShot(img.getAsFile()); }
    // A pasted picture with no words (a screenshot) can't be read without Nano: say so instead of doing nothing.
    else if (img && !items.some((i) => i.type === "text/plain")) { e.preventDefault(); needNanoForShot(); }
  }, { signal: stop.signal });

  const show = (r: CheckResult, how: HTMLElement, picture?: string) => {
    clear(out);
    const answers: Partial<Record<string, Reply>> = {};
    const all = Object.values(QUESTIONS).flat();
    let asking = asksAtOnce(r);
    const card = h("section", { class: "card result" });
    const head = h("div", { class: "result-head" });
    const meter = h("div", { class: "likely" });
    const ask = h("div", { class: "ask" });
    const todo = h("div", {}), practiseSlot = h("div", {}), reportSlot = h("div", {});
    checked = true;
    if (getNano) getNano.hidden = true;
    // Offered where code isn't sure: "Possible" (where Nano adds most on real texts) and "None found".
    const offerHead = h("strong", {}), offerText = h("span", {});
    const offer = canGet ? h("div", { class: "get-nano nano-offer" }, h("p", { class: "small" }, offerHead, " ", offerText), nanoButton("Download Gemini Nano and check again")) : null;
    let reportFor: boolean | null = null;
    let report: ReturnType<typeof reportCard> | null = null;

    const refresh = (focusNext = false) => {
      const score = totalScore(r, answers), lv = levelOf(score), L = LEVELS[lv];
      const told = Object.entries(answers).filter(([id, a]) => (all.find((q) => q.id === id)?.answers[a!].points ?? 0) > 0).length;
      card.className = `card result ${L.cls}`;
      clear(head); head.append(h("span", { class: "lvl-icon", "aria-hidden": "true" }, L.icon), h("h2", {}, L.title));
      clear(meter);
      const signs = r.found.length;
      meter.append(
        h("div", { class: "meter", role: "meter", "aria-label": "How likely it is a scam", "aria-valuemin": 0, "aria-valuemax": 3, "aria-valuenow": lv, "aria-valuetext": L.title },
          ...LEVELS.map((x, i) => h("span", { class: `seg${i <= lv ? ` on lv-${lv}` : ""}` }))),
        h("div", { class: "meter-scale", "aria-hidden": "true" }, ...LEVELS.map((x, i) => h("span", { class: i === lv ? "now" : "" }, x.short))),
        h("p", { class: "small muted" }, basis(signs, told), !asksQuestions(r) ? " That's clear enough without questions." : " A rough guide, not a measured chance."));

      clear(ask);
      const q = asking ? nextQuestion(r, answers) : null;
      const asked = Object.keys(answers);
      if ((asking && q) || asked.length) {
        ask.append(h("h3", {}, "Questions only you can answer"),
          h("p", { class: "small muted" }, "Bait can't see who sent this or what happened before. Your answers stay on this computer, and they can only add warning signs, never remove one."));
        for (const id of asked) {
          const qq = all.find((x) => x.id === id)!, e = qq.answers[answers[id]!];
          ask.append(h("div", { class: `answered${e.points > 0 ? " raised" : ""}` },
            h("div", { class: "small muted" }, qq.ask, " ", h("strong", {}, answers[id] === "yes" ? "Yes" : answers[id] === "no" ? "No" : "Not sure")),
            h("div", {}, e.points > 0 ? "🚩 " : "", e.note)));
        }
        if (q) {
          const text = h("p", { class: "q-text", tabindex: -1 }, q.ask);
          const pick = (a: Reply) => { answers[q.id] = a; refresh(true); };
          ask.append(h("div", { class: "question" },
            h("div", { class: "small muted" }, `Question ${asked.length + 1} of up to ${MAX_QUESTIONS}`), text,
            h("div", { class: "q-buttons" },
              h("button", { class: "btn", on: { click: () => pick("yes") } }, "Yes"),
              h("button", { class: "btn", on: { click: () => pick("no") } }, "No"),
              h("button", { class: "btn", on: { click: () => pick("unsure") } }, "Not sure"))));
          if (focusNext) text.focus({ preventScroll: true });
        } else if (asked.length) {
          ask.append(h("p", { class: "q-done", tabindex: -1 }, score >= SURE && messageScore(r) < SURE ? "That's enough to be sure. See what to do below." : "Thanks. That's all the questions for this message."));
          if (focusNext) (ask.querySelector(".q-done") as HTMLElement).focus({ preventScroll: true });
        }
      } else if (asksQuestions(r)) {
        ask.append(h("button", { class: "btn", on: { click: () => { asking = true; refresh(true); } } }, "Not sure? Answer a few quick questions"));
      }

      if (offer) {
        offer.hidden = lv >= 2;
        offerHead.textContent = lv === 1 ? "Want a closer read?" : "Want a second opinion?";
        offerText.textContent = lv === 1
          ? `Code only spots common warning signs. Gemini Nano, the AI built into Chrome, reads the whole message, still on this computer. ${NANO_ADDS.possible}`
          : `${NANO_ADDS.codeMisses} Gemini Nano, the AI built into Chrome, can read the whole message too, still on this computer.`;
      }

      clear(todo);
      if (lv > 0) {
        const advice = adviceFor(r);
        todo.append(h("h3", {}, "What to do"),
          h("ul", { class: "tips" }, ...advice.steps.map((s) => h("li", {}, s))),
          h("p", { class: "small muted" }, "Advice from the FTC: ", ...advice.sources.flatMap((s, i) => [i ? " · " : "", ext(s.url, s.label)])));
      }
      else if (!signs) todo.append(h("p", {}, "That doesn't prove it's safe. If it asks for money, codes or personal details, check with someone you trust first."),
        h("p", { class: "small muted miss-rate" }, MISSES));

      clear(practiseSlot);
      const type = lv > 0 ? typeFor(r) : "none";
      const practise = PRACTICE_FOR[type] ? store.find(PRACTICE_FOR[type]!) : undefined;
      if (practise && opts.practiseBase) practiseSlot.append(h("div", { class: "practise-row" },
        h("a", { class: "btn", href: `${opts.practiseBase}#/play/${practise.id}`, target: "_blank", rel: "noopener" }, `Practise this kind of scam: ${practise.title} ↗`),
        h("span", { class: "small muted" }, "Opens Bait in a new tab. Your message isn't sent there.")));
      else if (practise && r.text) practiseSlot.append(h("div", { class: "practise-row" },
        h("button", { class: "btn primary", on: { click: () => { keepMessagePractice(practiceFromMessage(r.text, practise)); location.hash = `#/play/${MESSAGE_PRACTICE_ID}`; } } },
          "▶ Practise replying to this message"),
        h("span", { class: "small muted" }, "See where it leads, safely. It stays on this computer. Or try the full practice: ",
          h("a", { href: `#/play/${practise.id}` }, practise.title), ".")));

      // The report keeps what was typed in it; it's rebuilt only when it appears or its heading changes.
      // An unasked-for code means "change your password", not "report a scam", unless someone asked for the code.
      const reportable = lv > 0 && (contextOf(r) !== "code" || answers.wants_code === "yes" || r.level !== "none");
      const want = reportable ? lv >= 2 : null;
      if (want !== reportFor) { reportFor = want; clear(reportSlot); report = want === null ? null : reportCard(r, want); if (report) reportSlot.append(report.el); }
      report?.setTold(answerFacts(answers));
    };

    const parts = [head, meter, ask,
      r.text && picture
        ? h("div", { class: "read-row" }, marked("p", "msg-text", r.text, r.found.map((f) => f.quote)),
            h("figure", {}, h("img", { src: picture, alt: "The screenshot you added" }), h("figcaption", {}, "Your screenshot, read by Gemini Nano on this computer")))
        : r.text ? marked("p", "msg-text", r.text, r.found.map((f) => f.quote)) : null,
      r.found.length
        ? h("ul", { class: "flaglist" }, ...r.found.map((f) => {
            const sign = SIGNS.find((s) => s.id === f.id)!;
            return h("li", {}, h("strong", {}, "🚩 ", sign.label), h("div", { class: "small" }, "“", f.quote, "” · ", sign.why),
              h("div", { class: "when" }, f.by === "model" ? "Found by Gemini Nano, and its quote checked by code" : "Found by code"));
          }))
        : null,
      offer, todo, practiseSlot,
      h("div", { class: "explain-meta small muted" }, how, "A second opinion, not a guarantee.")];
    card.append(...parts.filter((x): x is HTMLElement => !!x));
    refresh();
    out.append(card, reportSlot);
    reveal(card);
  };
  // The answer can land below the fold on a laptop screen: bring it into view, gently unless motion is reduced.
  const reveal = (el: Element | null) => el?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });

  btn.addEventListener("click", async () => {
    const text = area.value.trim();
    if (!text && !shot) { clear(out); out.append(h("p", { class: "error" }, "Paste the message, or add a screenshot of it.")); return; }
    btn.disabled = true; clear(out);
    const sentBefore = ledger.cloudBytes();
    if (!nano) {
      show(decide(text, null), h("span", { class: "where script" }, `Checked by code only: ${why}`));
      btn.disabled = false; return;
    }
    out.append(h("p", { class: "muted", role: "status" }, shot ? "Gemini Nano is reading your screenshot on this computer…" : "Gemini Nano is reading it on this computer…"));
    reveal(out);
    try {
      // A screenshot is read first, then its words get the same check as pasted text (Nano reads images well but
      // names fewer warning signs from them: see the README's evaluation).
      let words = text, readMs = 0;
      if (shot) {
        const read = await checkMessage(null, { mimeType: shot.mimeType, data: shot.data });
        words = cleanTranscript(read.answer.text);
        readMs = read.ms;
        if (!words) throw new Error("no words found in the picture");
        const status = out.querySelector("[role=status]");
        if (status) status.textContent = "Read it. Now checking the words, still on this computer…";
      }
      const { answer, ms } = await checkMessage(words);
      const r = decide(words, answer);
      const sent = ledger.cloudBytes() - sentBefore;
      show(r, h("span", { class: "where dev" }, `🔒 ${shot ? "Read and checked" : "Checked"} on this computer by Gemini Nano · ${((ms + readMs) / 1000).toFixed(1)} s · ${sent} bytes sent`), shot?.url);
    } catch (err) {
      if (shot && !text) { clear(out); out.append(h("p", { class: "error" }, `Gemini Nano couldn't read the screenshot (${(err as Error).message}). Paste the words instead.`)); }
      else show(decide(text, null), h("span", { class: "where script" }, `Checked by code only: Gemini Nano had a problem (${(err as Error).message})`));
    } finally { btn.disabled = false; }
  });

  // Declared before show() runs: the box above the result gives way to the offer inside it.
  getNano = canGet ? h("div", { class: "get-nano" },
    h("p", { class: "small" }, h("strong", {}, "Gemini Nano isn't downloaded yet. "), "Code checks your message right now. With Nano, Chrome also reads it like a person would, and can read screenshots, still without sending anything."),
    nanoButton("Download Gemini Nano")) : null;

  root.append(
    ...(opts.compact ? [] : [
      h("div", { class: "eyebrow" }, nano ? "Gemini Nano · on this computer only" : "On this computer only"),
      h("h1", {}, "Got a strange message? ", h("span", { class: "accent" }, "Check it privately.")),
      h("p", { class: "lede", style: "max-width:48rem" }, "Paste a text or email you received, or add a screenshot. It's read on this computer and never sent anywhere, because a real message can hold your name, your bank or your family's details.")]),
    h("div", { class: "drill-page" },
      h("div", {},
        h("div", { class: "row" }, h("span", { class: "small muted" }, "Try an example:"), ...EXAMPLES.map((e) =>
          h("button", { class: "btn small", on: { click: () => { area.value = e.text; void setShot(null); } } }, e.label))),
        area,
        h("div", { class: "row" }, pick, file, thumb),
        stImg !== "available" ? h("p", { class: "small muted" }, nano ? "Screenshots need a newer Gemini Nano with image input. Paste the words instead." : "Screenshots need Gemini Nano on this computer. Paste the words instead.") : null,
        h("div", { class: "row" }, btn),
        getNano,
        out),
      h("aside", { class: "card side-note" }, tile("shield"),
        h("h3", {}, "Your message stays here"),
        nano
          ? h("p", { class: "small" }, "Gemini Nano runs inside Chrome on this computer. It works with the Wi-Fi off, and the receipt in the top bar stays at 0 sent.")
          : h("p", { class: "small" }, canGet ? "Until Gemini Nano is downloaded, code checks the message against common warning signs." : "This browser doesn't have Gemini Nano, so code checks the message against common warning signs.",
              " Nothing is sent: the cloud is never used for real messages."),
        h("p", { class: "small muted" }, "Code keeps only warning signs whose quoted words are really in your message, so the model can't invent one."))),
  );
  if (opts.text) area.value = opts.text;
  if (opts.text && opts.autoCheck) btn.click();
}
