import "./styles.css";
import { h } from "./ui/dom";
import { fish } from "./ui/art";
import { renderHome } from "./ui/home";
import { renderPlay } from "./ui/play";
import { renderDebrief } from "./ui/debrief";
import { renderLedger } from "./ui/ledger";
import { renderDrill } from "./ui/drill";
import { ledger, stats } from "./ai";
import { applyTextSize, store } from "./store";

// Dev server only: lets the video recorder see which step of the scam the game is on.
if (import.meta.env.DEV) Object.assign(window, { __bait: store });
applyTextSize(store.settings.textSize);

const app = document.getElementById("app")!;
const view = h("main", { class: "view", id: "main" });
const pill = h("a", { class: "pill", href: "#/ledger", title: "Your receipt: everything this app sent to the cloud" });
const net = h("span", { class: "net", role: "status", hidden: navigator.onLine }, "✈️ Offline: still running on this computer");
addEventListener("offline", () => { net.hidden = false; });
addEventListener("online", () => { net.hidden = true; });

function drawPill() {
  const sent = ledger.cloudCount();
  pill.replaceChildren("🧾 ", h("b", {}, String(stats.onDevice)), h("span", { class: "pw" }, " on this computer"), " · ", h("i", {}, String(sent)), h("span", { class: "pw" }, " sent to the cloud"));
  pill.setAttribute("aria-label", `Receipt: ${stats.onDevice} AI calls on this computer, ${sent} request${sent === 1 ? "" : "s"} sent to the cloud`);
}
ledger.onChange(drawPill);
setInterval(drawPill, 2000);

const navLinks = [h("a", { href: "#/" }, "Practise"), h("a", { href: "#/new" }, "Make a drill"), h("a", { href: "#/ledger" }, "Receipt")];
const nav = h("nav", { class: "nav", "aria-label": "Main" }, ...navLinks);

app.append(
  h("header", { class: "top" },
    h("a", { class: "brand", href: "#/", "aria-label": "Bait, home" }, fish("wary"), "Bait"),
    nav,
    h("div", { class: "top-right" }, net, pill)),
  view,
);

async function route() {
  const hash = location.hash || "#/";
  window.scrollTo(0, 0);
  const section = hash.startsWith("#/new") ? "#/new" : hash.startsWith("#/ledger") ? "#/ledger" : hash.startsWith("#/play") || hash === "#/debrief" ? "" : "#/";
  for (const a of navLinks) a.classList.toggle("on", a.getAttribute("href") === section);
  const play = hash.match(/^#\/play\/(.+)$/);
  if (play) {
    const pb = store.find(decodeURIComponent(play[1]));
    if (pb) return renderPlay(view, pb);
  }
  if (hash === "#/debrief") return renderDebrief(view);
  if (hash === "#/ledger") return renderLedger(view);
  if (hash === "#/new") return renderDrill(view);
  return renderHome(view);
}

window.addEventListener("hashchange", () => void route());
drawPill();
void route();
