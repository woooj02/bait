// Share a practice with someone: a bundled scenario is a plain link; a drill travels inside the link itself
// (compressed JSON after #, so it never reaches a server). Only the scenario is shared: never replies or results.
import { playbookProblems } from "./playbook";
import type { Playbook } from "./types";

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function pipe(bytes: Uint8Array, t: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(t)).arrayBuffer());
}

export async function encodeDrill(pb: Playbook): Promise<string> {
  const { id, title, subtitle, kind, opener, persona, fictional, stages, flags, tips } = pb;
  const json = JSON.stringify({ v: 1, id, title, subtitle, kind, opener, persona, fictional, stages, flags, tips });
  return b64url(await pipe(new TextEncoder().encode(json), new CompressionStream("deflate-raw")));
}

const MAX_JSON = 40_000;

/** A drill from someone else's link is untrusted: size-capped, re-checked like a fresh drill, and given safe sources. */
export async function decodeDrill(data: string): Promise<Playbook> {
  let json: string;
  try {
    const bytes = await pipe(unb64url(data), new DecompressionStream("deflate-raw"));
    if (bytes.length > MAX_JSON) throw new Error("too big");
    json = new TextDecoder().decode(bytes);
  } catch { throw new Error("this link is damaged or incomplete"); }
  let o: Record<string, unknown>;
  try { o = JSON.parse(json); } catch { throw new Error("this link is damaged or incomplete"); }
  const id = `drill-${String(o.id ?? "").replace(/^drill-/, "").replace(/[^a-z0-9]/gi, "").slice(0, 24) || Date.now().toString(36)}`;
  // Only the fields a drill is made of are taken from the link; anything else in it is dropped.
  const { title, subtitle, kind, opener, persona, fictional, stages, flags, tips } = o;
  const pb = { id, title, subtitle, kind, opener, persona, fictional, stages, flags, tips,
    sources: [{ name: "A drill someone shared with you", url: "#" }], generated: { fromAlert: "Shared link", at: new Date().toISOString() } } as Playbook;
  const problems = playbookProblems(pb);
  if (problems.length) throw new Error(`it didn't pass Bait's safety and structure checks (${problems.slice(0, 2).join("; ")})`);
  return pb;
}

export async function shareLink(pb: Playbook, origin = location.origin): Promise<string> {
  return pb.generated ? `${origin}/#/d/${await encodeDrill(pb)}` : `${origin}/#/play/${encodeURIComponent(pb.id)}`;
}
