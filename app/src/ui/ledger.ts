import { h, clear, fmtBytes } from "./dom";
import { ledger, stats } from "../ai";

export function renderLedger(root: HTMLElement): void {
  clear(root);
  root.append(
    h("h1", {}, "What left this device"),
    h("p", { class: "lede" }, "Every request this app sent to the cloud in this session, with its exact contents. On-device calls never leave your computer, so they are only counted."),
    h("div", { class: "card row stats" },
      h("div", {}, h("div", { class: "big" }, String(stats.onDevice)), h("div", { class: "muted small" }, "AI calls on this computer")),
      h("div", {}, h("div", { class: "big" }, String(ledger.cloudCount())), h("div", { class: "muted small" }, "requests to the cloud")),
      h("div", {}, h("div", { class: "big" }, fmtBytes(ledger.cloudBytes())), h("div", { class: "muted small" }, "sent in total"))),
    ledger.entries.length
      ? h("div", { class: "ledger" }, ...ledger.entries.map((e) => h("details", { class: "card" },
          h("summary", {}, h("strong", {}, e.feature), h("span", { class: "muted small" }, ` · ${new Date(e.at).toLocaleTimeString()} · ${e.mode} · ${e.model} · ${fmtBytes(e.bytes)}${e.failed ? ` · failed (${e.failed})` : ""}`)),
          h("pre", {}, e.payload))))
      : h("p", { class: "card" }, "Nothing has left this device yet."),
    h("p", {}, h("a", { class: "btn", href: "javascript:history.back()" }, "← Back")),
  );
}
