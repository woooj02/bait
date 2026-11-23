import "./styles.css";
import { h } from "./ui/dom";
import { renderHome } from "./ui/home";
import { renderPlay } from "./ui/play";
import { renderDebrief } from "./ui/debrief";
import { renderLedger } from "./ui/ledger";
import { renderDrill } from "./ui/drill";
import { ledger, stats } from "./ai";
import { store } from "./store";

// Dev server only: lets the video recorder see which step of the scam the game is on.
if (import.meta.env.DEV) Object.assign(window, { __bait: store });

const app = document.getElementById("app")!;
const view = h("main", { class: "view" });
const pill = h("a", { class: "pill", href: "#/ledger", title: "Everything this app sent to the cloud" });
const net = h("span", { class: "net", role: "status", hidden: navigator.onLine }, "✈️ Offline: still running on this computer");
addEventListener("offline", () => { net.hidden = false; });
addEventListener("online", () => { net.hidden = true; });

function drawPill() {
  pill.textContent = `What left this device: ${ledger.cloudCount()} request${ledger.cloudCount() === 1 ? "" : "s"} · ${stats.onDevice} on-device call${stats.onDevice === 1 ? "" : "s"}`;
}
ledger.onChange(drawPill);
setInterval(drawPill, 2000);

app.append(
  h("header", { class: "top" },
    h("a", { class: "brand", href: "#/" }, h("span", { class: "hook" }, "🪝"), "Bait"),
    h("div", { class: "top-right" }, net, pill)),
  view,
);

async function route() {
  const hash = location.hash || "#/";
  window.scrollTo(0, 0);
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
