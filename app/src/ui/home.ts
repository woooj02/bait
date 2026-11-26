import { h, clear } from "./dom";
import { fish, shortKind, tile, tileFor } from "./art";
import { store, type Partner, type TextSize } from "../store";
import { deviceStatus, prepareDevice, type DeviceStatus } from "../ai";
import { cloudConfigured } from "../firebase";
import { shareBox } from "./share";

const NANO_TEXT: Record<DeviceStatus, string> = {
  available: "Ready on this computer.",
  downloadable: "Not downloaded yet: a one-time download of about 4 GB.",
  downloading: "Downloading…",
  unavailable: "Not available in this browser.",
  missing: "Not available in this browser.",
};

export const PARTNER_NAME: Record<Partner, string> = {
  on_device: "Gemini Nano, on this computer",
  in_cloud: "Gemini in the cloud",
  scripted: "Fixed script, no AI",
};

/** The three ways to play the scammer, as radio cards. Used in the settings and the first-game chooser. */
function partnerOptions(st: DeviceStatus, name: string, onPick: (p: Partner) => void, recommend?: Partner): HTMLElement {
  const current = store.settings.partner;
  const opt = (p: Partner, title: string, body: (string | HTMLElement)[], enabled = true) =>
    h("label", { class: `opt ${current === p ? "on" : ""} ${enabled ? "" : "off"}` },
      h("input", { type: "radio", name, value: p, checked: current === p, disabled: !enabled, on: { change: () => onPick(p) } }),
      h("span", {}, h("strong", {}, title, recommend === p ? h("span", { class: "rec" }, "Recommended") : null), h("span", { class: "small" }, ...body)));
  return h("div", { class: "seg", role: "radiogroup", "aria-label": "Who plays the scammer" },
    opt("on_device", PARTNER_NAME.on_device, ["Private: your replies never leave this computer. ", h("span", { class: "muted" }, NANO_TEXT[st])], st === "available"),
    cloudConfigured() ? opt("in_cloud", PARTNER_NAME.in_cloud, ["Works in any browser. Your replies are sent to Google to write the scammer's answers, so use made-up details. Every request is on your receipt."]) : null,
    opt("scripted", PARTNER_NAME.scripted, ["Private and simple: the scammer follows a written script, and code reads your replies."]));
}

function nanoHelp(): HTMLElement {
  return h("details", { class: "help small" },
    h("summary", {}, "How to get Gemini Nano in Chrome"),
    h("ul", {},
      h("li", {}, "Desktop Chrome on Windows 10 or 11, macOS 13+, Linux, or a Chromebook Plus."),
      h("li", {}, "At least 22 GB free on the drive with your Chrome profile."),
      h("li", {}, "A graphics card with more than 4 GB of memory, or 16 GB of RAM and 4 CPU cores."),
      h("li", {}, "An unmetered connection for the one-time download. After that, it works offline."),
      h("li", {}, "To check, open ", h("code", {}, "chrome://on-device-internals"), ".")),
    h("a", { href: "https://developer.chrome.com/docs/ai/get-started", target: "_blank", rel: "noopener" }, "Chrome's requirements"));
}

/** Before the first game on a computer without Gemini Nano ready: ask who should play the scammer, once. Where Chrome
 *  can download Nano, that comes first, with progress, so the private partner is one click away; the script and the
 *  cloud stay as fallbacks while it downloads or if it fails (an independent audit, 2026-11-26). */
function choosePartner(st0: DeviceStatus): Promise<boolean> {
  return new Promise((resolve) => {
    let st = st0;
    const dlg = h("dialog", { class: "chooser", "aria-labelledby": "chooser-title" }) as HTMLDialogElement;
    const go = h("button", { class: "btn primary", disabled: true }, "Start practising →");
    const opts = h("div");
    const lede = h("p", { class: "muted" });
    const nano = h("div", { class: "get-nano chooser-nano", "aria-live": "polite" });
    const pick = (p: Partner) => { store.settings.partner = p; store.saveSettings(); go.disabled = false; drawOpts(); };
    const drawOpts = () => {
      clear(opts);
      // While Nano can be downloaded, the download is the recommendation; no badge on the fallbacks.
      opts.append(partnerOptions(st, "chooser", pick, st === "available" ? "on_device" : st === "downloadable" || st === "downloading" ? undefined : cloudConfigured() ? "in_cloud" : "scripted"));
      lede.textContent = st === "available" ? "Gemini Nano is ready. Your replies stay on this computer."
        : st === "downloadable" || st === "downloading" ? "Practise privately with Gemini Nano after a one-time download, or start now with one of the others."
        : "Gemini Nano isn't available in this browser, so the private on-device partner can't run here. Choose one of these:";
    };
    const drawNano = (phase: "offer" | "downloading" | "failed" | "ready", pct = -1, err = "") => {
      clear(nano);
      if (phase === "ready") { nano.append(h("p", { class: "small" }, "✓ Gemini Nano is ready on this computer.")); return; }
      nano.append(h("p", { class: "small" }, h("strong", {}, "Private practice: "), "Gemini Nano plays the scammer on this computer, so your replies never leave it. One-time download, about 4 GB; after that it works offline."));
      if (phase === "downloading") {
        nano.append(h("div", { class: "dl-bar", role: "progressbar", "aria-label": "Downloading Gemini Nano", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.max(0, Math.round(pct * 100)) },
          h("span", { style: `width:${Math.max(3, Math.round(Math.max(0, pct) * 100))}%` })),
          h("p", { class: "small muted" }, pct >= 0 ? `Downloading… ${Math.round(pct * 100)}%. You can start now with another partner and switch in Practice settings later.` : "Starting the download…"));
        return;
      }
      if (phase === "failed") nano.append(h("p", { class: "error small" }, `The download didn't finish (${err}). Choose the script or the cloud for now; you can try again in Practice settings.`));
      nano.append(h("button", { class: "btn primary small", on: { click: async () => {
        drawNano("downloading");
        try {
          await prepareDevice((p) => drawNano("downloading", p));
          for (let i = 0; i < 10 && (await deviceStatus()) !== "available"; i++) await new Promise((r) => setTimeout(r, 1000));
          st = await deviceStatus();
          if (st !== "available") throw new Error("Chrome hasn't made it ready yet");
          drawNano("ready"); pick("on_device"); go.focus();
        } catch (e) { st = await deviceStatus(); drawNano("failed", -1, (e as Error).message); drawOpts(); }
      } } }, phase === "failed" ? "Try the download again" : "Download Gemini Nano and practise privately"));
    };
    const canGet = st === "downloadable" || st === "downloading";
    dlg.append(h("h2", { id: "chooser-title" }, "Who should play the scammer?"), lede, ...(canGet ? [nano] : []), opts,
      h("div", { class: "row" }, go, h("button", { class: "btn ghost", on: { click: () => { dlg.close(); resolve(false); } } }, "Cancel")));
    drawOpts();
    if (canGet) drawNano(st === "downloading" ? "downloading" : "offer");
    go.addEventListener("click", () => { dlg.close(); resolve(true); });
    dlg.addEventListener("cancel", () => resolve(false));
    dlg.addEventListener("close", () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  });
}

/** Before any game, including one opened from a shared link: Gemini Nano if this computer has it, otherwise ask once. */
export async function ensurePartner(): Promise<boolean> {
  if (store.settings.partner !== null) return true;
  const st = await deviceStatus();
  if (st === "available") { store.settings.partner = "on_device"; store.saveSettings(); return true; }
  return choosePartner(st);
}

export async function renderHome(root: HTMLElement): Promise<void> {
  clear(root);
  const status = await deviceStatus();
  if (status === "available" && store.settings.partner === null) { store.settings.partner = "on_device"; store.saveSettings(); }

  const partnerChip = h("a", { class: "chip-status", href: "#settings" });
  const drawChip = () => {
    const p = store.settings.partner;
    partnerChip.replaceChildren(h("span", { class: `dot ${p === "on_device" ? "ok" : p === "in_cloud" ? "cloud" : "warn"}` }),
      p ? `Scammer: ${PARTNER_NAME[p]}` : status === "available" ? "Gemini Nano is ready on this computer" : "You'll choose who plays the scammer");
  };
  drawChip();
  partnerChip.addEventListener("click", (e) => { e.preventDefault(); root.querySelector("#settings")?.scrollIntoView({ behavior: "smooth" }); });

  // Settings: who plays the scammer, coach mode, text size.
  const partnerBox = h("div");
  const drawPartner = (st: DeviceStatus, progress?: number) => {
    clear(partnerBox);
    partnerBox.append(partnerOptions(st, "partner", (p) => { store.settings.partner = p; store.saveSettings(); drawPartner(st); drawChip(); }));
    if (st === "downloadable" || st === "downloading") {
      partnerBox.append(h("button", { class: "btn small", disabled: st === "downloading", on: { click: async () => {
        try { await prepareDevice((p) => drawPartner("downloading", p)); const now = await deviceStatus(); if (now === "available") { store.settings.partner = "on_device"; store.saveSettings(); } drawPartner(now); drawChip(); }
        catch (err) { partnerBox.append(h("p", { class: "error" }, `Download failed: ${(err as Error).message}`)); }
      } } }, st === "downloading" ? `Downloading Gemini Nano… ${Math.round((progress ?? 0) * 100)}%` : "Download Gemini Nano (one time, about 4 GB)"));
    }
    if (st !== "available") partnerBox.append(nanoHelp());
  };
  drawPartner(status);

  const sizes = h("div", { class: "sizes", role: "group", "aria-label": "Text size" }, ...(["normal", "lg", "xl"] as TextSize[]).map((sz, i) =>
    h("button", { type: "button", "aria-pressed": String(store.settings.textSize === sz), "aria-label": ["Normal text", "Large text", "Larger text"][i], on: { click: (e) => {
      store.settings.textSize = sz; store.saveSettings();
      for (const b of sizes.children) b.setAttribute("aria-pressed", String(b === e.currentTarget));
    } } }, "A")));

  const coach = h("label", { class: "switch" },
    h("input", { type: "checkbox", role: "switch", checked: store.settings.coach, on: { change: (e) => { store.settings.coach = (e.target as HTMLInputElement).checked; store.saveSettings(); } } }),
    h("span", {}, h("strong", {}, "Coach me"), h("span", { class: "small muted", style: "display:block" }, "Show red flags and what they've learned about you as it happens. Turn off to test yourself.")));

  const startGame = async (e: Event, href: string) => {
    if (store.settings.partner !== null) return;
    e.preventDefault();
    if (await choosePartner(status)) location.hash = href.slice(1);
    drawChip(); drawPartner(status);
  };

  const cards = h("div", { class: "scenarios", id: "scenarios" }, ...store.playbooks().map((pb) => {
    const art = tileFor(pb);
    const href = `#/play/${encodeURIComponent(pb.id)}`;
    return h("a", { class: "card scenario", href, on: { click: (e) => void startGame(e, href) } },
      h("div", { class: `art wash-${art.wash}` }, tile(art.kind)),
      h("div", { class: "body" },
        h("div", { class: "kind" }, shortKind(pb), h("span", { class: "days" }, ` · ${pb.stages.length} steps`)),
        h("h3", {}, pb.title),
        h("p", {}, pb.subtitle),
        h("span", { class: "go" }, "Start practice →")));
  }),
    h("a", { class: "card scenario new", href: "#/new" },
      h("div", { class: "art wash-mint" }, tile("alert")),
      h("div", { class: "body" },
        h("div", { class: "kind" }, "New · uses public alerts only"),
        h("h3", {}, "Make a drill from a real alert"),
        h("p", {}, "Scams change every month. Paste a public FBI or FTC warning and Gemini turns it into a new practice scam."),
        h("span", { class: "go" }, "Build a drill →"))));

  const demo = h("div", { class: "demo-phone", "aria-label": "Example of a practice conversation", role: "img" },
    h("div", { class: "demo-head" }, h("div", { class: "avatar" }, "L"), h("div", {}, h("strong", { class: "small" }, "+1 (303) 555-0147"), h("div", { class: "muted small" }, "Not in your contacts")), h("span", { class: "demo-label" }, "Example")),
    h("div", { class: "bubble them" }, "Hi Margaret! Are we still on for lunch Thursday? 😊", h("div", { class: "meta" }, h("span", { class: "where dev" }, "on this computer · 0 bytes sent"))),
    h("div", { class: "bubble me" }, "Sorry, wrong number! I'm Ruth, from Lakewood."),
    h("div", { class: "note-chip knows" }, "📍", h("span", {}, "They now know your name and your town")),
    h("div", { class: "bubble them" }, "Oh, I'm so sorry Ruth! Lakewood is lovely. Do you live there on your own?", h("div", { class: "meta" }, h("span", { class: "where dev" }, "on this computer · 0 bytes sent"))),
    h("div", { class: "note-chip flag" }, "🚩", h("span", {}, "Red flag: a stranger texts “by mistake” and keeps chatting")));

  root.append(
    h("section", { class: "hero" },
      h("div", {},
        h("div", { class: "eyebrow" }, "Scam practice, on your own computer"),
        h("h1", {}, "Get scammed here, ", h("span", { class: "accent" }, "where it costs nothing.")),
        h("p", { class: "lede" }, "A patient practice scammer texts you over a few “days”, the way real ones do. Spot the turn, say no, and see what you gave away."),
        h("div", { class: "row cta" },
          h("a", { class: "btn primary", href: "#/play/wrong-number", on: { click: (e) => void startGame(e, "#/play/wrong-number") } }, "Start your first practice →"),
          h("a", { class: "btn", href: "#/check" }, "🔍 Check a message I got")),
        h("div", { class: "row" }, partnerChip,
          h("a", { class: "small hero-link", href: "#private", on: { click: (e) => { e.preventDefault(); root.querySelector("#private")?.scrollIntoView({ behavior: "smooth" }); } } }, "How it stays private ↓"))),
      demo),
    h("section", { class: "stat-band" },
      h("div", { class: "num" }, "$7.7B"),
      h("p", {}, "lost to scams by Americans 60 and over in 2025, as reported to the FBI: up 59% in a year. Investment scams, which start with days of friendly texts, cost them the most. ",
        h("a", { href: "https://www.ic3.gov/AnnualReport/Reports/2025_IC3Report.pdf", target: "_blank", rel: "noopener" }, "FBI IC3 2025 report"))),
    h("div", { class: "section-head" }, h("h2", {}, "Choose a practice scam"), h("span", { class: "muted small" }, "Each one follows a real FBI warning.")),
    cards,
    familyBand(),
    h("a", { class: "check-band", href: "#/check" }, tile("shield"),
      h("div", {}, h("h3", {}, "Got a strange message for real?"), h("p", {}, "Paste it or add a screenshot. It's read on this computer, by Gemini Nano when Chrome has it, the warning signs are pointed out, and nothing is sent anywhere.")),
      h("span", { class: "btn" }, "Check a message →")),
    h("div", { class: "section-head", id: "private" }, h("h2", {}, "How Bait keeps your replies private")),
    h("div", { class: "split" },
      h("div", { class: "card" }, h("span", { class: "where dev" }, "On this computer · Gemini Nano"), h("h3", {}, "Everything you type"),
        h("ul", {}, h("li", {}, "Plays the scammer"), h("li", {}, "Reads each reply for what you gave away"), h("li", {}, "Checks real messages you got, even screenshots"), h("li", {}, "Keeps working offline"))),
      h("div", { class: "card" }, h("span", { class: "where cloud" }, "In the cloud · Gemini"), h("h3", {}, "Public facts, and only what you allow"),
        h("ul", {}, h("li", {}, "Turns a public FBI alert into a new drill"), h("li", {}, "Explains your result in 15 languages"), h("li", {}, "Your replies only if you choose it to play the scammer: Bait asks first, and lists each one on your receipt"), h("li", {}, "Never a real message you check"))),
      h("div", { class: "card" }, h("span", { class: "where script" }, "🧾 Your receipt"), h("h3", {}, "Proof, not promises"),
        h("ul", {}, h("li", {}, "Every cloud request, with its exact contents"), h("li", {}, "Counted live in the top bar"), h("li", {}, h("a", { href: "#/ledger" }, "Open your receipt"))))),
    h("div", { class: "section-head", id: "settings" }, h("h2", {}, "Practice settings")),
    h("section", { class: "card settings" },
      h("div", {}, h("h3", {}, "Who plays the scammer"), partnerBox),
      h("div", {}, h("h3", {}, "While you practise"), coach, h("h3", {}, "Text size"), sizes)),
    h("p", { class: "fine" }, "Practice only. Every name, app, link and number in these scenarios is made up. Not affiliated with the FBI or any bank. If you think you have been scammed, report it at ",
      h("a", { href: "https://www.ic3.gov", target: "_blank", rel: "noopener" }, "ic3.gov"), " and call your bank using the number on your card."),
  );
}

/** For the people who worry about someone: pick a practice and send it. The link holds the scenario only. */
function familyBand(): HTMLElement {
  const bundled = store.playbooks().filter((p) => !p.generated && !p.privateMessage);
  const slot = h("div");
  const pick = h("select", { "aria-label": "Practice to send", on: { change: () => draw() } },
    ...bundled.map((p, i) => h("option", { value: p.id, selected: i === bundled.length - 1 }, p.title))) as HTMLSelectElement;
  const draw = () => {
    const pb = bundled.find((p) => p.id === pick.value) ?? bundled[0];
    slot.replaceChildren(shareBox(pb, `Send “${pb.title}” to them`));
  };
  draw();
  return h("section", { class: "family-band", "aria-labelledby": "family-title" },
    h("div", { class: "section-head" }, h("h2", { id: "family-title" }, "Worried about a parent or grandparent?")),
    h("p", { class: "muted" }, "Send them a practice. It opens in their browser with no account and no app to install, and the link holds only the scenario. With Gemini Nano on their computer, their replies never leave it; otherwise Bait asks them who plays the scammer before anything is sent."),
    h("label", { class: "row small" }, "Practice to send", pick),
    slot);
}
