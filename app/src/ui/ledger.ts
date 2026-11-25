import { h, clear, fmtBytes } from "./dom";
import { fish } from "./art";
import { ledger, stats } from "../ai";

export function renderLedger(root: HTMLElement): void {
  clear(root);
  const line = (label: string, value: string) => h("div", { class: "rl" }, h("span", {}, label), h("b", {}, value));
  const failed = ledger.entries.filter((e) => e.failed).length;
  root.append(
    h("div", { class: "eyebrow" }, "Your receipt"),
    h("h1", {}, "What left this device"),
    h("p", { class: "lede", style: "max-width:46rem" }, "Every request Bait sent to the cloud in this session, with its exact contents. Calls to Gemini Nano never leave your computer, so they are only counted."),
    h("div", { class: "ledger-page" },
      h("div", { class: "receipt" },
        h("div", { class: "rh" }, "🧾 Receipt · this session"),
        line("AI calls on this computer", String(stats.onDevice)),
        line("Requests to the cloud", String(ledger.cloudCount())),
        failed ? line("  of which failed", String(failed)) : null,
        line("Sent in total", fmtBytes(ledger.cloudBytes())),
        h("hr"),
        h("div", { class: "small", style: "font-family:var(--sans)" }, "Code checks each cloud request before it goes: none may hold a real message you checked, and the explanation of your result may hold nothing you typed in practice. If one does, it is blocked and never sent. Your practice replies go to the cloud only if you chose Gemini in the cloud to play the scammer, and each of those requests is listed here.")),
      h("div", { class: "ledger-list" },
        ledger.entries.length
          ? h("div", {}, ...ledger.entries.map((e) => h("details", { class: "card" },
              h("summary", {}, h("span", { class: "where cloud" }, "☁️ ", e.feature), h("span", { class: "muted small" }, `${new Date(e.at).toLocaleTimeString()} · ${e.mode} · ${e.model} · ${fmtBytes(e.bytes)}`),
                e.failed ? h("span", { class: "where script" }, `failed: ${e.failed}`) : null),
              h("pre", {}, e.payload))))
          : h("div", { class: "card test-mode" }, fish("wary"), h("div", {}, h("h2", { class: "h3" }, "Nothing has left this device yet."), h("p", { class: "muted" }, "Practice with Gemini Nano and nothing ever will. Drills and translated debriefs send only public facts, and they'll be listed here."))))),
    h("p", {}, h("a", { class: "btn", href: "javascript:history.back()" }, "← Back")),
  );
}
