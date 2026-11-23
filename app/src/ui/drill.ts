import { h, clear, fmtBytes } from "./dom";
import alerts from "../content/alerts.json";
import { drillBytes } from "../engine/drill";
import { playbookProblems } from "../engine/playbook";
import { makeDrill, type DrillProgress } from "../ai";
import { cloudConfigured } from "../firebase";
import { store } from "../store";
import type { Playbook } from "../engine/types";

export function renderDrill(root: HTMLElement): void {
  clear(root);
  const area = h("textarea", { rows: 12, class: "alert-text", placeholder: "Paste the text of a public scam alert (FBI, FTC, your state's attorney general, AARP)…" }) as HTMLTextAreaElement;
  const preview = h("div", { class: "small muted" });
  const out = h("div");
  const btn = h("button", { class: "btn primary" }, "Build the drill");
  const update = () => { preview.textContent = area.value.trim() ? `Only this alert text will be sent, in three short requests: about ${fmtBytes(drillBytes(area.value))} including instructions. Nothing about you.` : ""; };
  area.addEventListener("input", update);

  const progress: DrillProgress = { alert: "" };
  btn.addEventListener("click", async () => {
    const text = area.value.trim();
    if (text.length < 200) { clear(out); out.append(h("p", { class: "error" }, "Paste the full alert: at least a paragraph.")); return; }
    btn.disabled = true; clear(out);
    const status = h("p", { class: "muted" }, "Gemini is reading the alert…");
    out.append(status);
    try {
      const built = await makeDrill(text, (step, label) => { status.textContent = `Step ${step} of 3: ${label}…`; }, progress);
      const raw = { ...built, id: `drill-${Date.now().toString(36)}`, sources: [{ name: "The alert you pasted", url: "#" }] } as Playbook;
      raw.generated = { fromAlert: text.slice(0, 120), at: new Date().toISOString() };
      const problems = playbookProblems(raw);
      if (problems.length) throw new Error(`the drill didn't pass our safety and structure checks (${problems.slice(0, 3).join("; ")}). Try again.`);
      store.addDrill(raw);
      clear(out);
      out.append(h("div", { class: "card" }, h("div", { class: "kind" }, raw.kind), h("h3", {}, raw.title), h("p", {}, raw.subtitle),
        h("p", { class: "small" }, `${raw.stages.length} steps · ${raw.flags.length} red flags · checked: no real links, phone numbers or companies.`),
        h("a", { class: "btn primary", href: `#/play/${raw.id}` }, "Practise it now →")));
    } catch (err) {
      const done = [progress.outline, progress.plan, progress.lines].filter(Boolean).length;
      clear(out); out.append(h("p", { class: "error" }, `Couldn't build it: ${(err as Error).message}`));
      if (done && progress.alert === text) out.append(h("p", { class: "small muted" }, `Steps finished so far are kept: "Build the drill" continues from step ${done + 1}.`));
    } finally { btn.disabled = false; }
  });

  root.append(
    h("h1", {}, "Make a drill from a real alert"),
    h("p", { class: "lede" }, "Scammers change their scripts every month. Agencies publish warnings, but warnings are easy to skim. Paste one here and Gemini in the cloud turns it into a practice scam you can play on this computer."),
    h("div", {}, cloudConfigured() ? null : h("p", { class: "card error" }, "Cloud features aren't set up on this copy of Bait, so this page can't build drills yet.")),
    h("div", { class: "row wrap" }, h("span", { class: "small muted" }, "Or start from a real FBI alert:"),
      ...(alerts as { id: string; title: string; url: string; text: string }[]).map((a) =>
        h("button", { class: "btn small", on: { click: () => { area.value = `${a.title}\n${a.url}\n\n${a.text}`; update(); } } }, a.title))),
    area, preview,
    h("div", { class: "row" }, btn, h("a", { class: "btn", href: "#/" }, "Cancel")),
    out,
  );
}
