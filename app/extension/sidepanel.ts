// Bait's side panel: the web app's "Check a message", on whatever text was selected. Gemini Nano reads it through
// Firebase AI Logic on this computer. This build has no Firebase project configured (vite.extension.mjs), so
// there is nothing it could send to the cloud, and `npm run build:extension` fails if a project key gets in.
import "../src/styles.css";
import { h } from "../src/ui/dom";
import { fish } from "../src/ui/art";
import { renderCheck } from "../src/ui/check";

const WEB_APP = "https://bait-cfef0.web.app/";
type Pending = { text?: string } | undefined;

const view = h("main", { class: "panel-main" });
document.body.classList.add("panel");
document.body.append(
  h("header", { class: "panel-top" }, fish("wary"),
    h("div", {}, h("strong", {}, "Bait"), h("div", { class: "small muted" }, "Checks a message on this computer. Nothing is sent."))),
  view);

const show = (text?: string) => renderCheck(view, { text, autoCheck: !!text, compact: true, practiseBase: WEB_APP });

// The panel may open before or after the menu click's text arrives: take it either way, once.
void chrome.storage.session.get("pending").then(({ pending }) => {
  const p = pending as Pending;
  void show(p?.text);
  if (p) void chrome.storage.session.remove("pending");
});
chrome.storage.session.onChanged.addListener((changes) => {
  const p = changes.pending?.newValue as Pending;
  if (p?.text) { void show(p.text); void chrome.storage.session.remove("pending"); }
});
