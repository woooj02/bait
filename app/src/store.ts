// App state kept in memory and localStorage (this device only).
import wrong from "./content/wrong-number.json";
import phantom from "./content/phantom-hacker.json";
import grandchild from "./content/grandchild.json";
import { asPlaybook, playbookProblems } from "./engine/playbook";
import type { GameState, Playbook } from "./engine/types";

export type Partner = "on_device" | "in_cloud" | "scripted";

const BUNDLED: Playbook[] = [asPlaybook(wrong), asPlaybook(phantom), asPlaybook(grandchild)];
const DRILLS_KEY = "bait.drills.v1";
const SETTINGS_KEY = "bait.settings.v1";

export type TextSize = "normal" | "lg" | "xl";
export interface Settings { coach: boolean; partner: Partner | null; language: string; textSize: TextSize }

export const store = {
  settings: { coach: true, partner: null, language: "Spanish", textSize: "normal", ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") } as Settings,
  game: null as GameState | null,
  playbook: null as Playbook | null,

  saveSettings(): void { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); applyTextSize(this.settings.textSize); },

  drills(): Playbook[] {
    // Each saved drill is checked on load; one that fails today's checks is skipped, not the whole list.
    try { const list = JSON.parse(localStorage.getItem(DRILLS_KEY) || "[]"); return Array.isArray(list) ? list.filter((d) => !playbookProblems(d).length) as Playbook[] : []; } catch { return []; }
  },
  addDrill(p: Playbook): void {
    const list = this.drills().filter((d) => d.id !== p.id);
    localStorage.setItem(DRILLS_KEY, JSON.stringify([p, ...list].slice(0, 20)));
  },
  playbooks(): Playbook[] { return [...BUNDLED, ...this.drills()]; },
  find(id: string): Playbook | undefined { return this.playbooks().find((p) => p.id === id); },
};

export function applyTextSize(size: TextSize): void {
  document.documentElement.classList.toggle("text-lg", size === "lg");
  document.documentElement.classList.toggle("text-xl", size === "xl");
}
