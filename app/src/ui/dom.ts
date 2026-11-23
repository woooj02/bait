type Child = Node | string | number | null | undefined | false;
type Props = Record<string, unknown> & { class?: string; on?: Record<string, (e: Event) => void> };

/** Tiny DOM builder: h("div", { class: "x", on: { click } }, "text", child). */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "on") for (const [ev, fn] of Object.entries(v as Record<string, (e: Event) => void>)) el.addEventListener(ev, fn);
    else if (k === "class") el.className = String(v);
    else if (k === "html") el.innerHTML = String(v);
    else if (v === true) el.setAttribute(k, "");
    else if (v !== false && v != null) el.setAttribute(k, String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(typeof c === "number" ? String(c) : c);
  return el;
}

/** A paragraph of text with each quoted phrase (found case-insensitively) wrapped in <mark>. */
export function marked(tag: "p" | "div", cls: string, text: string, quotes: string[], title?: (q: string) => string): HTMLElement {
  const el = h(tag, { class: cls });
  const lower = text.toLowerCase();
  const spans: [number, number][] = [];
  for (const q of quotes) {
    const needle = q.toLowerCase().trim();
    const i = needle.length >= 2 ? lower.indexOf(needle) : -1;
    if (i >= 0) spans.push([i, i + needle.length]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  let at = 0;
  for (const [s, e] of spans) {
    if (s < at) continue;
    el.append(text.slice(at, s), h("mark", title ? { title: title(text.slice(s, e)) } : {}, text.slice(s, e)));
    at = e;
  }
  el.append(text.slice(at));
  return el;
}

export function clear(el: Element): void { while (el.firstChild) el.firstChild.remove(); }

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function fmtBytes(n: number): string {
  return n < 1024 ? `${n} bytes` : `${(n / 1024).toFixed(1)} KB`;
}
