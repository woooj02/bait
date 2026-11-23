import { h, clear } from "./dom";
import { store } from "../store";
import { summarize } from "../engine/game";
import { debriefPayload, PrivacyError } from "../engine/ledger";
import { debrief, ledger, stats } from "../ai";
import { cloudConfigured } from "../firebase";
import { REVEAL_ICON, REVEAL_LABEL } from "./play";

const GRADE_TEXT: Record<string, string> = {
  "Spotted early": "You spotted it early.",
  Spotted: "You spotted it before the money talk.",
  "Close call": "Close call: you stopped during the money request.",
  Caught: "They got you this time. That's what practice is for.",
};

const LANGUAGES = ["English", "Spanish", "Chinese (Simplified)", "Vietnamese", "Tagalog", "Korean", "Hindi", "Nepali", "Arabic", "Russian", "Portuguese", "French", "German", "Japanese", "Haitian Creole"];

export function renderDebrief(root: HTMLElement): void {
  clear(root);
  const s = store.game, pb = store.playbook;
  if (!s || !pb) { location.hash = "#/"; return; }
  const sum = summarize(s, pb);
  const caught = sum.outcome.kind === "lost";

  const stages = h("ol", { class: "stages" }, ...pb.stages.map((st, i) => {
    const here = i + 1 === sum.stageReached;
    const cls = [i + 1 < sum.stageReached ? "past" : "", here ? (caught ? "here lost" : "here won") : "", st.isAsk ? "ask" : ""].join(" ");
    return h("li", { class: cls }, h("span", { class: "day" }, st.day), h("span", {}, st.label ?? (st.isAsk ? "💰 The ask" : st.id.replace(/[_-]/g, " "))));
  }));

  const flags = h("ul", { class: "flaglist" }, ...sum.flags.map((f) =>
    h("li", { class: f.shownAt === null ? "unseen" : "" },
      h("strong", {}, f.shownAt === null ? "○ " : "🚩 ", f.label),
      h("div", { class: "small" }, f.explain),
      h("div", { class: "small muted" }, f.shownAt === null ? "Didn't come up before the end." : `Appeared at message ${f.shownAt}.`))));

  const byKind = new Map<string, string[]>();
  for (const r of sum.reveals) byKind.set(r.kind, [...(byKind.get(r.kind) ?? []), r.text]);
  const dossier = sum.reveals.length
    ? h("div", { class: "dossier wide" }, ...[...byKind].map(([k, v]) => h("div", { class: "chip" }, h("span", {}, REVEAL_ICON[k] ?? "•"), h("span", {}, h("strong", {}, REVEAL_LABEL[k] ?? k, ": "), v.join(", ")))))
    : h("p", {}, "Nothing. They learned nothing about you. 👏");

  const out = h("div", { class: "explain-out" });
  // Rewritten after each "Explain" request, so its counts always match the header and the ledger.
  const privacy = h("section", { class: "card privacy" });
  const n = (k: number, word: string) => `${k} ${word}${k === 1 ? "" : "s"}`;
  const updatePrivacy = () => {
    clear(privacy);
    privacy.append(h("strong", {}, "Privacy check: "),
      `${n(stats.onDevice, "AI call")} ran on this computer. ${n(ledger.cloudCount(), "request")} went to the cloud (${ledger.cloudBytes()} bytes), and none of them contained your replies`,
      s.turns.some((t) => t.source === "in_cloud") ? ", except the cloud partner you chose." : ".",
      " ", h("a", { href: "#/ledger" }, "See exactly what left this device"));
  };
  updatePrivacy();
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
      out.append(h("div", { class: "explain" }, r.text), h("p", { class: "small muted" },
        r.source === "in_cloud" ? "Written by Gemini in the cloud. It received only the scenario type, the red flags and your result, never your messages. See “What left this device”." : "Written by Gemini Nano on this computer, because the cloud wasn't reachable."));
    } catch (err) {
      clear(out);
      out.append(h("p", { class: "error" }, err instanceof PrivacyError ? `Blocked before sending: ${err.message}.` : `Couldn't write it: ${(err as Error).message}`));
    } finally { explainBtn.disabled = false; out.style.minHeight = ""; updatePrivacy(); }
  });

  root.append(h("div", { class: "debrief" },
    h("section", { class: `card verdict ${caught ? "lost" : "won"}` },
      h("div", { class: "grade" }, sum.grade),
      h("h1", {}, GRADE_TEXT[sum.grade]),
      h("p", {}, sum.outcome.reason, " ", `You reached step ${sum.stageReached} of ${sum.totalStages} after ${sum.messages} messages. The money request starts at step ${sum.firstAskStage}.`),
      stages),
    h("div", { class: "grid2" },
      h("section", { class: "card" }, h("h2", {}, "What they knew about you"), dossier,
        sum.reveals.length ? h("p", { class: "small muted" }, "Real scammers write this down and use it in their next message, or sell it.") : null),
      h("section", { class: "card" }, h("h2", {}, "The red flags"), flags)),
    h("section", { class: "card" }, h("h2", {}, "What to do for real"),
      h("ul", { class: "tips" }, ...pb.tips.map((t) => h("li", {}, t.text, h("span", { class: "small muted" }, ` (${t.source})`)))),
      pb.stat ? h("p", { class: "small" }, pb.stat.text, h("span", { class: "muted" }, ` (${pb.stat.source})`)) : null,
      h("p", { class: "small" }, "Sources: ", ...pb.sources.flatMap((src, i) => [i ? " · " : "", h("a", { href: src.url, target: "_blank", rel: "noopener" }, src.name)]))),
    cloudConfigured() || navigator.onLine === false
      ? h("section", { class: "card" }, h("h2", {}, "Hear it in your language"), h("div", { class: "row" }, sel, explainBtn), out)
      : null,
    privacy,
    h("div", { class: "row" },
      h("a", { class: "btn primary", href: `#/play/${encodeURIComponent(pb.id)}` }, "Practise again"),
      h("a", { class: "btn", href: "#/" }, "Try another scam"))));
}
