import { h, clear, fmtBytes } from "./dom";
import { fish, shortKind } from "./art";
import { store } from "../store";
import { summarize } from "../engine/game";
import { debriefPayload, PrivacyError } from "../engine/ledger";
import { debrief, ledger, stats } from "../ai";
import { cloudConfigured } from "../firebase";
import { REVEAL_ICON, REVEAL_LABEL } from "./play";
import { shareBox } from "./share";
import { findReuse, MISUSE } from "../engine/reuse";
import type { Turn } from "../engine/types";
import { nextPractice } from "../engine/next";

const GRADE_TEXT: Record<string, string> = {
  "Spotted early": "You spotted it early.",
  Spotted: "You spotted it before the money talk.",
  "Close call": "Close call: you stopped during the money request.",
  Caught: "They got you this time. That's what practice is for.",
};

const LANGUAGES = ["English", "Spanish", "Chinese (Simplified)", "Vietnamese", "Tagalog", "Korean", "Hindi", "Nepali", "Arabic", "Russian", "Portuguese", "French", "German", "Japanese", "Haitian Creole"];

const plural = (k: number, word: string) => `${k} ${word}${k === 1 ? "" : "s"}`;

export function renderDebrief(root: HTMLElement): void {
  clear(root);
  const s = store.game, pb = store.playbook;
  if (!s || !pb) { location.hash = "#/"; return; }
  const sum = summarize(s, pb);
  const caught = sum.outcome.kind === "lost";
  const seen = sum.flags.filter((f) => f.shownAt !== null);
  const unseen = sum.flags.filter((f) => f.shownAt === null);
  const cloudPartner = s.turns.some((t) => t.source === "in_cloud");
  // Replies note whether they went to the cloud (a game can move to Nano midway). Older saved games don't: count them all.
  const replies = s.turns.filter((t) => t.from === "player");
  const repliesSent = replies.some((t) => t.source) ? replies.filter((t) => t.source === "in_cloud").length : cloudPartner ? replies.length : 0;

  const track = h("ol", { class: "track", "aria-label": "The steps of this scam" }, ...pb.stages.map((st, i) => {
    const here = i + 1 === sum.stageReached;
    const cls = [i + 1 < sum.stageReached ? "past" : "", here ? (caught ? "here lost" : "here won") : "", st.isAsk ? "ask" : ""].join(" ");
    return h("li", { class: cls, "aria-current": here ? "step" : false },
      h("span", { class: "pt" }, here ? (caught ? "✕" : "✓") : ""),
      h("span", { class: "d" }, st.day),
      h("span", { class: "lbl" }, st.label ?? st.id.replace(/[_-]/g, " ")));
  }));

  const byKind = new Map<string, string[]>();
  for (const r of sum.reveals) byKind.set(r.kind, [...(byKind.get(r.kind) ?? []), r.text]);
  const dossier = sum.reveals.length
    ? h("div", { class: "dossier" }, ...[...byKind].map(([k, v]) => h("div", { class: "chip" }, h("span", { class: "ic" }, REVEAL_ICON[k] ?? "•"), h("span", {}, h("strong", {}, REVEAL_LABEL[k] ?? k, ": "), v.join(", ")))))
    : h("p", {}, "Nothing. They learned nothing about you. 👏");

  // How they used what you told them: the lines that reused a fact (plain code over the model's own words), then how
  // real scammers use that kind of detail, from the FBI.
  const reuse = findReuse(s);
  const misuse = [...new Map(sum.reveals.map((r) => [MISUSE[r.kind].text, MISUSE[r.kind]])).values()];
  const used = sum.reveals.length
    ? h("section", { class: "card used" }, h("h2", {}, "How they used what you told them"),
        reuse.length
          ? h("ul", { class: "reuse" }, ...reuse.map((u) => h("li", {},
              h("div", { class: "told" }, h("span", { class: "ic" }, REVEAL_ICON[u.reveal.kind] ?? "•"), "You told them ", h("strong", {}, u.reveal.text.replace(/\s*\(a name you gave them\)$/, ""))),
              h("div", { class: "back" }, h("span", { class: "arrow", "aria-hidden": "true" }, "↳"), `Message ${u.message} used it: `, h("q", {}, u.quote)))))
          : h("p", { class: "small muted" }, cloudPartner || s.turns.some((t) => t.source === "on_device" && !t.fallback)
            ? "This time the scammer didn't bring it up again. Real ones keep it for later."
            : "The fixed script can't learn, so it never used them. With Gemini Nano or the cloud partner, the scammer weaves your details into its next messages."),
        h("ul", { class: "misuse small" }, ...misuse.map((m) => h("li", {}, m.text, h("span", { class: "muted" }, ` (${m.source})`)))))
    : null;

  // A card to print and keep by the phone. Nothing typed here: the blanks are filled in by hand.
  const card = h("div", { class: "fridge-card", id: "fridge-card", hidden: true },
      h("h2", {}, "Before I send money or share details"),
      h("ol", {},
        ...pb.tips.slice(0, 2).map((t) => h("li", {}, t.text.replace(/\s*\(FBI[^)]*\)\s*$/, ""))),
        h("li", {}, "Never pay a stranger with gift cards, crypto, a wire or cash handed to a courier.")),
      h("div", { class: "blank" }, h("span", {}, "Our family's secret word"), h("span", { class: "line" })),
      h("div", { class: "blank" }, h("span", {}, "I call to check (a number I already have)"), h("span", { class: "line" })),
      h("p", { class: "src" }, "From FBI warnings ", [...new Set(pb.tips.slice(0, 2).map((t) => t.source.replace(/^FBI (?:PSA )?/, "")))].join(", "), " and I-120324-PSA. Report scams at ReportFraud.ftc.gov or ic3.gov."));
  // Print only the card: a copy goes into its own top-level box, and print CSS hides everything else.
  const printCard = () => {
    const copy = card.cloneNode(true) as HTMLElement;
    copy.hidden = false; copy.removeAttribute("id");
    const box = h("div", { id: "print-root" }, copy);
    document.body.append(box); document.documentElement.classList.add("print-card");
    const done = () => { box.remove(); document.documentElement.classList.remove("print-card"); window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    window.print();
  };
  const toggle = h("button", { class: "btn small ghost", "aria-expanded": "false", "aria-controls": "fridge-card", on: { click: () => {
    card.hidden = !card.hidden; toggle.setAttribute("aria-expanded", String(!card.hidden)); toggle.textContent = card.hidden ? "See the card" : "Hide the card";
  } } }, "See the card");
  const fridge = h("section", { class: "card fridge", "aria-label": "A card to print and keep by the phone" },
    h("div", { class: "fridge-side" },
      h("h2", {}, "🖨️ A card to keep by the phone"),
      h("p", { class: "small muted" }, "One page with two rules from this scam's FBI warning, plus blanks for your family's secret word and a number to call back. The FBI suggests a secret word only your family knows. Write it by hand: Bait never asks for it."),
      h("div", { class: "row" },
        h("button", { class: "btn small", on: { click: printCard } }, "Print the card"),
        toggle)),
    card);

  const flags = h("div", {},
    seen.length
      ? h("ul", { class: "flaglist" }, ...seen.map((f) => h("li", {}, h("strong", {}, "🚩 ", f.label), h("div", { class: "small" }, f.explain), h("div", { class: "when" }, `Appeared at message ${f.shownAt}`))))
      : h("p", { class: "muted" }, "You stopped them before any red flag showed. Here's what was coming:"),
    unseen.length
      ? h("details", { class: "more-flags", open: !seen.length },
          h("summary", {}, `${plural(unseen.length, "more red flag")} this scam uses`),
          h("ul", {}, ...unseen.map((f) => h("li", {}, h("strong", {}, f.label), ": ", f.explain))))
      : null);

  // Explain in another language: Gemini in the cloud gets only public facts; Gemini Nano writes it offline.
  const out = h("div", { class: "explain-out" });
  const receipt = h("div", { class: "receipt", "aria-label": "Receipt for this session" });
  const drawReceipt = () => {
    clear(receipt);
    const line = (label: string, value: string | HTMLElement) => h("div", { class: "rl" }, h("span", {}, label), h("b", {}, value));
    receipt.append(
      h("div", { class: "rh" }, "🧾 Receipt · this session"),
      line("AI calls on this computer", String(stats.onDevice)),
      line("Requests sent to the cloud", String(ledger.cloudCount())),
      line("Bytes sent", fmtBytes(ledger.cloudBytes())),
      h("hr"),
      line("Your replies sent", cloudPartner ? `${repliesSent} (cloud partner)` : h("span", { class: "ok" }, "0 ✓")),
      h("hr"),
      h("a", { href: "#/ledger" }, "See exactly what left this device →"));
  };
  drawReceipt();
  const sel = h("select", { "aria-label": "Language" }, ...LANGUAGES.map((l) => h("option", { value: l, selected: l === store.settings.language }, l))) as HTMLSelectElement;
  const explainBtn = h("button", { class: "btn" }, "Explain my result in this language");
  explainBtn.addEventListener("click", async () => {
    store.settings.language = sel.value; store.saveSettings();
    explainBtn.disabled = true;
    out.style.minHeight = `${out.offsetHeight}px`; // a second request keeps the old answer's space: the page doesn't jump
    clear(out); out.append(h("p", { class: "muted" }, "Writing…"));
    const payload = debriefPayload(pb, sum, sel.value);
    try {
      const r = await debrief(payload, s, sel.value);
      clear(out);
      out.append(h("div", { class: "explain" }, r.text), h("div", { class: "explain-meta small muted" },
        ...(r.source === "in_cloud"
          ? [h("span", { class: "where cloud" }, "☁️ Written by Gemini in the cloud"), "It received only the scam type, the red flags and your result, never your messages."]
          : [h("span", { class: "where dev" }, "🔒 Written by Gemini Nano on this computer"), "The cloud wasn't reachable, so it was written here."])));
    } catch (err) {
      clear(out);
      out.append(h("p", { class: "error" }, err instanceof PrivacyError ? `Blocked before sending: ${err.message}.` : `Couldn't write it: ${(err as Error).message}`));
    } finally { explainBtn.disabled = false; out.style.minHeight = ""; drawReceipt(); }
  });

  root.append(h("div", { class: "debrief" },
    h("section", { class: `verdict ${caught ? "lost" : "won"}` },
      fish(caught ? "hooked" : "free"),
      h("div", {},
        h("span", { class: "grade" }, sum.grade), h("span", { class: "kind", style: "margin-left:.6rem" }, `${shortKind(pb)} · ${pb.title}`),
        h("h1", {}, GRADE_TEXT[sum.grade]),
        h("p", {}, sum.outcome.reason),
        corrections(s.turns),
        h("div", { class: "tiles" },
          h("div", {}, h("div", { class: "n" }, `Step ${sum.stageReached} of ${sum.totalStages}`), h("div", { class: "l" }, caught ? "where they got you" : "where you stopped them", sum.firstAskStage > 0 ? ` · the money request starts at step ${sum.firstAskStage}` : "")),
          h("div", {}, h("div", { class: "n" }, String(sum.reveals.length)), h("div", { class: "l" }, sum.reveals.length === 1 ? "detail about you they wrote down" : "details about you they wrote down")),
          h("div", {}, h("div", { class: "n" }, `${seen.length} of ${sum.flags.length}`), h("div", { class: "l" }, `red flags appeared, in ${plural(sum.messages, "message")}`))),
        track)),
    h("div", { class: "grid2" },
      h("section", { class: "card notebook" }, h("h2", {}, "📓 Their notes on you"), dossier,
        sum.reveals.length ? h("p", { class: "small muted" }, "Real scammers write this down and use it in their next message, or sell it.") : null),
      h("section", { class: "card" }, h("h2", {}, "The red flags"), flags)),
    used,
    h("section", { class: "card" }, h("h2", {}, "What to do for real"),
      h("ul", { class: "tips" }, ...pb.tips.map((t) => h("li", {}, h("span", {}, t.text, h("span", { class: "small muted" }, ` (${t.source})`))))),
      pb.stat ? h("p", { class: "small" }, pb.stat.text, h("span", { class: "muted" }, ` (${pb.stat.source})`)) : null,
      h("p", { class: "small" }, "Sources: ", ...pb.sources.flatMap((src, i) => [i ? " · " : "", h("a", { href: src.url, target: "_blank", rel: "noopener" }, src.name)]))),
    h("div", { class: "privacy-row" },
      receipt,
      cloudConfigured() || navigator.onLine === false
        ? h("section", { class: "card lang" }, h("h2", {}, "Hear it in your language"),
            h("p", { class: "muted small" }, "Gemini explains your result in plain words for you, or for someone you'd like to share it with."),
            h("div", { class: "row" }, sel, explainBtn), out)
        : h("div")),
    fridge,
    pb.privateMessage ? null : shareBox(pb), // a practice built from a real message is never shared
    nextBox(pb, caught, sum.reveals)));
}

/** What to practise next, picked by plain code from this game: the same scam as a test if they got you, otherwise
 *  the scam built to draw out what you gave away. */
function nextBox(pb: Parameters<typeof nextPractice>[0], caught: boolean, reveals: Parameters<typeof nextPractice>[3]): HTMLElement {
  const next = pb.privateMessage ? null : nextPractice(pb, store.playbooks(), caught, reveals);
  const go = (testMode: boolean) => () => { if (testMode) { store.settings.coach = false; store.saveSettings(); } };
  return h("section", { class: "card next" },
    next
      ? h("div", {},
          h("div", { class: "kind" }, next.testMode ? "Next: test yourself" : "Next practice"),
          h("h2", {}, next.title),
          h("p", { class: "muted" }, `Because ${next.why}.`),
          h("div", { class: "row" },
            h("a", { class: "btn primary", href: `#/play/${encodeURIComponent(next.id)}`, on: { click: go(next.testMode) } }, next.testMode ? "Try it again, coach off →" : "Start this practice →"),
            next.id === pb.id ? h("a", { class: "btn", href: "#/" }, "Choose another scam") : h("a", { class: "btn", href: `#/play/${encodeURIComponent(pb.id)}` }, "Practise this one again")))
      : h("div", { class: "row" },
          h("a", { class: "btn primary", href: `#/play/${encodeURIComponent(pb.id)}` }, "Practise again"),
          h("a", { class: "btn", href: "#/" }, "Try another scam")));
}

/** Readings the player corrected during the game ("That's not what I meant"), shown so the result stays honest. */
function corrections(turns: Turn[]): HTMLElement | null {
  const fixed = turns.filter((t) => t.from === "player" && t.corrected);
  if (!fixed.length) return null;
  const said = (i: string) => (i === "refuses" ? "saying no" : i === "engaged" ? "not agreeing to anything" : i === "agrees" ? "going along with it" : "doing what they asked");
  return h("p", { class: "small muted corrected-note" }, `You corrected how ${fixed.length === 1 ? "one reply was" : `${fixed.length} replies were`} read: `,
    ...fixed.flatMap((t, i) => [i ? "; " : "", h("q", {}, t.text), ` was read as ${said(t.corrected!.from)}, you meant ${said(t.corrected!.to)}`]), ".");
}
