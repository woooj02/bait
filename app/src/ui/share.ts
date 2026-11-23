import { h } from "./dom";
import { fish, shortKind } from "./art";
import { shareLink } from "../engine/share";
import type { Playbook } from "../engine/types";

/** "Send this practice to someone": share sheet where the browser has one, plus copy and email. */
export function shareBox(pb: Playbook, heading = "Send this practice to someone you care about"): HTMLElement {
  const status = h("span", { class: "small muted", role: "status" });
  const text = `I practised spotting a ${shortKind(pb).toLowerCase().replace(/^new drill.*/, "new kind of scam")} on Bait. It's free and private: the practice scammer can run on your own computer. Try "${pb.title}":`;
  const link = shareLink(pb);
  const copy = h("button", { class: "btn small", on: { click: async () => {
    try { await navigator.clipboard.writeText(`${text} ${await link}`); status.textContent = "Copied. Paste it into a text or email."; }
    catch { status.textContent = "Couldn't copy here. Select the link below instead."; linkBox.hidden = false; }
  } } }, "📋 Copy a message with the link");
  const mail = h("a", { class: "btn small", href: "#", target: "_blank", rel: "noopener" }, "✉️ Email it");
  const share = "share" in navigator ? h("button", { class: "btn small", on: { click: async () => {
    try { await navigator.share({ title: `Bait: ${pb.title}`, text, url: await link }); } catch { /* closed */ }
  } } }, "📤 Share…") : null;
  const linkBox = h("input", { class: "link-box", readonly: true, hidden: true, "aria-label": "Link to this practice" }) as HTMLInputElement;
  void link.then((l) => {
    mail.setAttribute("href", `mailto:?subject=${encodeURIComponent(`Try this scam practice: ${pb.title}`)}&body=${encodeURIComponent(`${text}\n${l}`)}`);
    linkBox.value = l;
  });
  return h("section", { class: "card share" }, fish("wary"),
    h("div", {},
      h("h3", {}, heading),
      h("p", { class: "small muted" }, pb.generated
        ? "The whole drill travels inside the link, so it opens on their computer without an account. It holds only the scenario, never your replies or your result."
        : "The link opens this scenario. It holds nothing about you: not your replies, not your result."),
      h("div", { class: "row" }, share, copy, mail), status, linkBox));
}
