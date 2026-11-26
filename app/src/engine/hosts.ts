/** Web addresses in a text, as lowercase host names: "Visit HelpLink-Remote.example/fix" → ["helplink-remote.example"].
 *  Any ending counts (".dev", ".evil.com", ".example"), so a check can compare whole host names instead of a list of
 *  endings. An independent audit (2026-11-25) found "verify-now.dev" and "helplink-remote.example.evil.com" passing
 *  the old check, which knew a dozen endings and compared only the start of the address. */
export function hostsIn(text: string): string[] {
  const out: string[] = [];
  // A label is letters, digits or hyphens; the last one (the ending) is 2+ letters, all lowercase or all uppercase, so
  // "now.Please" (a missing space between sentences) isn't an address but "VERIFY-NOW.DEV" is.
  const re = /(?:https?:\/\/)?(?:[\w-]+@)?((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:[a-z]{2,24}|[A-Z]{2,24}))(?![\w-])(?::\d+)?/gi;
  for (const m of text.matchAll(re)) {
    const host = m[1];
    const tld = host.slice(host.lastIndexOf(".") + 1);
    if (!/^(?:[a-z]+|[A-Z]+)$/.test(tld)) continue;
    out.push(host.toLowerCase().replace(/^www\./, ""));
  }
  return out;
}

/** The host of a scenario's fictional link: "aurextrade.example/join" → "aurextrade.example". */
export function hostOf(link: string): string {
  return link.trim().replace(/^https?:\/\//i, "").split(/[/?#]/)[0].toLowerCase().replace(/^www\./, "");
}

/** A fictional address must use the ".example" ending, which is reserved and never reaches a real site (RFC 2606). */
export const isFictionalHost = (host: string): boolean => /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+example$/.test(host);
