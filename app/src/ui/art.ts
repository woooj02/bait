// Bait's artwork, drawn in code: the mascot (a fish that has learned to look at the hook first) and the glossy
// tiles on the scenario cards. Inline SVG, so the page needs no image requests.
import type { Playbook } from "../engine/types";

const INK = "#1B2A3A";
let uid = 0;

function svg(markup: string, cls: string, label?: string): HTMLElement {
  const wrap = document.createElement("span");
  wrap.className = cls;
  wrap.innerHTML = markup;
  const el = wrap.firstElementChild as SVGElement;
  if (label) { el.setAttribute("role", "img"); el.setAttribute("aria-label", label); }
  else el.setAttribute("aria-hidden", "true");
  return wrap;
}

export type Mood = "wary" | "free" | "hooked";

/** The mascot. wary: eyeing the hook (logo, home). free: swam off (you spotted it). hooked: caught this time. */
export function fish(mood: Mood = "wary", cls = "fish"): HTMLElement {
  const id = `fb${uid++}`;
  const body = `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFA270"/><stop offset="1" stop-color="#E9484E"/></linearGradient>`;
  const fishAt = (x: number, y: number, tilt: number, eye: string, mouth: string) => `
    <g transform="translate(${x} ${y}) rotate(${tilt})">
      <path d="M-28 0 L-50 -16 Q-45 0 -50 16 Z" fill="url(#${id})"/>
      <path d="M-6 -22 Q4 -34 16 -22" fill="url(#${id})"/>
      <ellipse cx="0" cy="0" rx="32" ry="23" fill="url(#${id})"/>
      <ellipse cx="-4" cy="-12" rx="18" ry="5.5" fill="#fff" opacity=".38"/>
      <path d="M-8 4 q8 9 17 3" fill="none" stroke="#fff" stroke-opacity=".65" stroke-width="3" stroke-linecap="round"/>
      ${eye}${mouth}
    </g>`;
  const hook = (x: number, y: number) => `
    <path d="M${x} 0 V${y}" stroke="${INK}" stroke-width="2"/>
    <path d="M${x} ${y} v12 a8 8 0 0 1 -16 0 v-6 l5 5" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
  let art = "";
  if (mood === "wary") {
    art = hook(104, 8) + fishAt(58, 66, -4,
      `<circle cx="16" cy="-4" r="8.5" fill="#fff"/><circle cx="19" cy="-8" r="4.2" fill="${INK}"/><circle cx="20.4" cy="-9.4" r="1.4" fill="#fff"/>`,
      `<path d="M26 9 q3 -1.5 5 .5" stroke="${INK}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`);
  } else if (mood === "free") {
    art = hook(108, 22) + fishAt(52, 66, 6,
      `<path d="M10 -5 q6 -6 12 0" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
      `<path d="M23 7 q4 4 8 -1" stroke="${INK}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`) +
      `<circle cx="100" cy="64" r="4" fill="none" stroke="#7FB6E8" stroke-width="2"/><circle cx="110" cy="52" r="2.6" fill="none" stroke="#7FB6E8" stroke-width="2"/><path d="M8 34 l3 -7 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 z" fill="#F5B83D"/>`;
  } else {
    // The mouth sits at about (92, 60) once the fish is tilted; the hook's point ends there, drawn over the fish.
    art = `<path d="M100 0 V58" stroke="${INK}" stroke-width="2"/>` + fishAt(62, 62, -18,
      `<circle cx="16" cy="-5" r="8.5" fill="#fff"/><circle cx="16" cy="-5" r="2.6" fill="${INK}"/>`,
      `<ellipse cx="29" cy="7" rx="3" ry="3.6" fill="${INK}"/>`) +
      `<path d="M100 56 v2 a6 6 0 0 1 -12 0 v-2" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`;
  }
  return svg(`<svg viewBox="0 0 120 100"><defs>${body}</defs>${art}</svg>`, cls,
    mood === "free" ? "A fish swimming away from an empty hook" : mood === "hooked" ? "A fish caught on a hook" : "A fish eyeing a hook");
}

const TILE: Record<string, { from: string; to: string; glyph: string }> = {
  chat: { from: "#FFB38A", to: "#EF5A4C", glyph: `<path d="M26 30h44a8 8 0 0 1 8 8v20a8 8 0 0 1-8 8H46l-12 10v-10h-8a8 8 0 0 1-8-8V38a8 8 0 0 1 8-8z" fill="#fff"/><path d="M32 56l10-9 8 6 14-13" fill="none" stroke="#EF5A4C" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M58 40h6v6" fill="none" stroke="#EF5A4C" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>` },
  shield: { from: "#8CC8FF", to: "#2F6FDB", glyph: `<path d="M48 20l24 9v17c0 16-10 27-24 32-14-5-24-16-24-32V29z" fill="#fff"/><rect x="45" y="33" width="6" height="22" rx="3" fill="#2F6FDB"/><circle cx="48" cy="63" r="3.6" fill="#2F6FDB"/>` },
  moon: { from: "#B8A6FF", to: "#4B3FB8", glyph: `<path d="M56 22a26 26 0 1 0 18 44A22 22 0 0 1 56 22z" fill="#fff"/><path d="M66 28l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#FFE08A"/><circle cx="74" cy="48" r="2" fill="#FFE08A"/>` },
  alert: { from: "#8FE3C3", to: "#13795B", glyph: `<rect x="26" y="20" width="36" height="50" rx="6" fill="#fff"/><path d="M33 33h22M33 42h22M33 51h14" stroke="#13795B" stroke-width="4" stroke-linecap="round"/><path d="M68 50l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="#FFE08A" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>` },
};

export function tile(kind: keyof typeof TILE, cls = "tile"): HTMLElement {
  const t = TILE[kind], id = `tg${uid++}`;
  return svg(`<svg viewBox="0 0 96 96"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0.9" y2="1"><stop offset="0" stop-color="${t.from}"/><stop offset="1" stop-color="${t.to}"/></linearGradient></defs>
    <rect x="4" y="4" width="88" height="88" rx="26" fill="url(#${id})"/>
    <ellipse cx="48" cy="17" rx="32" ry="9" fill="#fff" opacity=".28"/>
    <rect x="4.5" y="4.5" width="87" height="87" rx="25.5" fill="none" stroke="#fff" stroke-opacity=".45"/>${t.glyph}</svg>`, cls);
}

/** Which tile and colour wash a scenario card gets. */
export function tileFor(pb: Playbook): { kind: keyof typeof TILE; wash: string } {
  if (pb.generated) return { kind: "alert", wash: "mint" };
  if (pb.id === "phantom-hacker") return { kind: "shield", wash: "sky" };
  if (pb.id === "grandchild") return { kind: "moon", wash: "dusk" };
  return { kind: "chat", wash: "peach" };
}

/** Short scam-type names for cards and headers ("Grandparent scam", not the FBI's full category). */
export function shortKind(pb: Playbook): string {
  if (pb.generated) return "New drill · from a public alert";
  const k = pb.kind.replace(/\s*\(.*?\)/g, "").trim();
  if (/cryptocurrency|investment/i.test(k)) return "Investment scam";
  if (/tech support|impersonation/i.test(k)) return "Tech support scam";
  if (/grandparent/i.test(k)) return "Grandparent scam";
  return k;
}
