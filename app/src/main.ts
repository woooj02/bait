import "./styles.css";
import { h } from "./ui/dom";
import { fish, shortKind } from "./ui/art";
import { ensurePartner, renderHome } from "./ui/home";
import { renderPlay } from "./ui/play";
import { renderDebrief } from "./ui/debrief";
import { renderLedger } from "./ui/ledger";
import { renderDrill } from "./ui/drill";
import { renderCheck } from "./ui/check";
import { decodeDrill } from "./engine/share";
import { MESSAGE_PRACTICE_ID, messagePractice } from "./engine/practice";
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
  // No separate spoken name: screen readers read the pill's own words (kept for them on phones, where only the numbers
  // show), so what is heard matches what is seen (WCAG 2.5.3). The title says where the link goes.
}
ledger.onChange(drawPill);
setInterval(drawPill, 2000);

// On phones the nav becomes a bottom tab bar with an icon and a short label.
const navLink = (href: string, icon: string, full: string, short: string) =>
  h("a", { href }, h("span", { class: "ni", "aria-hidden": "true" }, icon), h("span", { class: "full" }, full), h("span", { class: "short" }, short));
const navLinks = [navLink("#/", "💬", "Practise", "Practise"), navLink("#/check", "🔍", "Check a message", "Check"), navLink("#/new", "📄", "Make a drill", "New drill"), navLink("#/ledger", "🧾", "Receipt", "Receipt")];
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
  const section = ["#/new", "#/ledger", "#/check"].find((s) => hash.startsWith(s)) ?? (hash.startsWith("#/play") || hash === "#/debrief" ? "" : "#/");
  for (const a of navLinks) a.classList.toggle("on", a.getAttribute("href") === section);
  const shared = hash.match(/^#\/d\/([\w-]+)$/);
  if (shared) {
    try {
      const pb = await decodeDrill(shared[1]);
      store.addDrill(pb);
      sessionStorage.setItem("bait.sharedArrival", pb.id); // the play page greets whoever opened the link
      location.replace(`#/play/${pb.id}`); return;
    }
    catch (err) {
      view.replaceChildren(h("div", { class: "card" }, h("h1", {}, "This practice link can't be opened"), h("p", {}, `Bait didn't open it: ${(err as Error).message}.`), h("a", { class: "btn", href: "#/" }, "Go to Bait's practice scams")));
      return;
    }
  }
  const play = hash.match(/^#\/play\/(.+)$/);
  if (play) {
    const id = decodeURIComponent(play[1]);
    const pb = id === MESSAGE_PRACTICE_ID ? messagePractice() : store.find(id);
    if (pb) {
      // A practice built from a real message never asks: it is played on this computer (play.ts).
      if (store.settings.partner === null && !pb.privateMessage) {
        view.replaceChildren(h("div", { class: "card" }, h("div", { class: "kind" }, shortKind(pb)), h("h1", {}, pb.title), h("p", {}, pb.subtitle)));
        if (!(await ensurePartner())) { location.replace("#/"); return; }
      }
      return renderPlay(view, pb);
    }
  }
  if (hash === "#/debrief") return renderDebrief(view);
  if (hash === "#/ledger") return renderLedger(view);
  if (hash === "#/new") return renderDrill(view);
  if (hash === "#/check") return renderCheck(view);
  return renderHome(view);
}

window.addEventListener("hashchange", () => void route());
drawPill();
void route();
