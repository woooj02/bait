import { h, clear } from "./dom";
import { store, type Partner } from "../store";
import { deviceStatus, prepareDevice, type DeviceStatus } from "../ai";
import { cloudConfigured } from "../firebase";

const STATUS_TEXT: Record<DeviceStatus, string> = {
  available: "Ready on this computer",
  downloadable: "Not downloaded yet",
  downloading: "Downloading…",
  unavailable: "not available in this browser (needs desktop Chrome with built-in AI turned on)",
  missing: "not available in this browser (needs desktop Chrome with built-in AI)",
};

export async function renderHome(root: HTMLElement): Promise<void> {
  clear(root);
  const status = await deviceStatus();
  if (status === "available" && store.settings.partner === null) { store.settings.partner = "on_device"; store.saveSettings(); }

  const partnerBox = h("section", { class: "card partner" });
  const drawPartner = (st: DeviceStatus, progress?: number) => {
    clear(partnerBox);
    const ready = st === "available";
    partnerBox.append(
      h("div", { class: "partner-head" },
        h("span", { class: `dot ${ready ? "ok" : "warn"}` }),
        h("strong", {}, "Practice partner: "),
        h("span", {}, ready ? "Gemini Nano, " : "Gemini Nano: ", STATUS_TEXT[st]),
        progress !== undefined ? h("span", { class: "muted" }, ` ${Math.round(progress * 100)}%`) : null),
      h("p", { class: "muted small" }, ready
        ? "The scammer runs on this computer. Your replies never leave it."
        : "The scammer normally runs on this computer, so your replies never leave it."),
    );
    if (st === "downloadable" || st === "downloading") {
      partnerBox.append(h("button", { class: "btn", on: { click: async (e) => {
        (e.currentTarget as HTMLButtonElement).disabled = true;
        try { await prepareDevice((p) => drawPartner("downloading", p)); drawPartner(await deviceStatus()); store.settings.partner = "on_device"; store.saveSettings(); }
        catch (err) { partnerBox.append(h("p", { class: "error" }, `Download failed: ${(err as Error).message}`)); }
      } } }, "Download the private practice partner (one time)"));
    }
    if (!ready) {
      partnerBox.append(h("details", { class: "help small" },
        h("summary", {}, "How to turn on the private practice partner"),
        h("ul", {},
          h("li", {}, "Desktop Chrome on Windows 10 or 11, macOS 13+, Linux, or a Chromebook Plus."),
          h("li", {}, "At least 22 GB free on the drive with your Chrome profile."),
          h("li", {}, "A graphics card with more than 4 GB of memory, or 16 GB of RAM and 4 CPU cores."),
          h("li", {}, "An unmetered connection for the one-time download. After that, it works offline."),
          h("li", {}, "To check, open ", h("code", {}, "chrome://on-device-internals"), ".")),
        h("a", { href: "https://developer.chrome.com/docs/ai/get-started", target: "_blank", rel: "noopener" }, "Chrome's requirements")));
      const pick = (p: Partner) => { store.settings.partner = p; store.saveSettings(); drawPartner(st); };
      partnerBox.append(h("div", { class: "choices" },
        h("label", { class: "choice" },
          h("input", { type: "radio", name: "partner", checked: store.settings.partner === "scripted", on: { change: () => pick("scripted") } }),
          h("span", {}, h("strong", {}, "Scripted partner. "), "Private, no AI: the scammer follows a fixed script.")),
        cloudConfigured() ? h("label", { class: "choice" },
          h("input", { type: "radio", name: "partner", checked: store.settings.partner === "in_cloud", on: { change: () => pick("in_cloud") } }),
          h("span", {}, h("strong", {}, "Cloud partner. "), "Gemini in the cloud plays the scammer. ",
            h("em", {}, "Your replies will be sent to Google to do this."), " Every request is listed under “What left this device”.")) : null,
      ));
    }
  };
  drawPartner(status);

  const coach = h("label", { class: "toggle" },
    h("input", { type: "checkbox", checked: store.settings.coach, on: { change: (e) => { store.settings.coach = (e.target as HTMLInputElement).checked; store.saveSettings(); } } }),
    h("span", {}, h("strong", {}, "Coach me. "), "Show red flags and what they've learned about you as it happens. Turn off to test yourself."));

  const cards = h("div", { class: "scenarios" }, ...store.playbooks().map((pb) =>
    h("a", { class: "card scenario", href: `#/play/${encodeURIComponent(pb.id)}` },
      h("div", { class: "kind" }, pb.generated ? "New drill · from a public alert" : pb.kind),
      h("h3", {}, pb.title),
      h("p", {}, pb.subtitle),
      h("span", { class: "go" }, "Start practice →"))),
    h("a", { class: "card scenario new", href: "#/new" },
      h("div", { class: "kind" }, "Cloud · public data only"),
      h("h3", {}, "Make a drill from a real alert"),
      h("p", {}, "Scams change every month. Paste a public FBI or FTC warning and Gemini turns it into a new practice scam."),
      h("span", { class: "go" }, "Build a drill →")));

  root.append(
    h("section", { class: "hero" },
      h("h1", {}, "Get scammed here, ", h("span", { class: "accent" }, "where it costs nothing.")),
      h("p", { class: "lede" }, "A patient practice scammer texts you over a few “days”, the way real ones do. Spot the turn, say no, and see what you gave away. It runs on your own computer, so your replies stay private."),
      h("p", { class: "stat" }, "In 2025, Americans 60 and over reported losing ", h("strong", {}, "$7.7 billion"), " to scams, up 59% in a year. ",
        h("a", { href: "https://www.ic3.gov/AnnualReport/Reports/2025_IC3Report.pdf", target: "_blank", rel: "noopener" }, "FBI IC3 2025 report"))),
    partnerBox,
    coach,
    h("h2", {}, "Choose a practice scam"),
    cards,
    h("p", { class: "fine" }, "Practice only. Every name, app, link and number in these scenarios is made up. Not affiliated with the FBI or any bank. If you think you have been scammed, report it at ",
      h("a", { href: "https://www.ic3.gov", target: "_blank", rel: "noopener" }, "ic3.gov"), " and call your bank using the number on your card."),
  );
}
