// All AI inference goes through Firebase AI Logic. One model per feature, each with its own inference mode:
//   scammer (default)   ONLY_ON_DEVICE   the player's replies never leave the device
//   scammer (consent)   ONLY_IN_CLOUD    only if the player explicitly chooses it; every request is in the ledger
//   observer            ONLY_ON_DEVICE   reads the player's reply for personal details and intent
//   debrief             PREFER_IN_CLOUD  public facts only (scenario, flags, grade, language); on-device when offline
//   drill maker         ONLY_IN_CLOUD    public alert text only
//   message checker     ONLY_ON_DEVICE   a real message the player received (text or screenshot): never sent
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, type GenerativeModel, type AI } from "firebase/ai";
import { cloudConfigured, cloudModelName, getFirebaseApp } from "./firebase";
import { Ledger, PrivacyError, assertNoPlayerData, assertNotPrivate, cleanDebrief } from "./engine/ledger";
import { observerPrompt, observerSchema, scammerSchema } from "./engine/prompts";
import { intentFromAnswers, type ObserverAnswers } from "./engine/backstop";
import { assembleDrill, linesPrompt, linesSchema, outlinePrompt, outlineSchema, planPrompt, planSchema, type DrillLines, type DrillOutline, type DrillPlan } from "./engine/drill";
import { checkPrompt, checkSchema } from "./engine/check";
import type { GameState, Observation } from "./engine/types";

export const ledger = new Ledger();
export const stats = { onDevice: 0, cloud: 0 };

const EN = { expectedInputs: [{ type: "text" as const, languages: ["en"] }], expectedOutputs: [{ type: "text" as const, languages: ["en"] }] };

export type DeviceStatus = "available" | "downloadable" | "downloading" | "unavailable" | "missing";

const WITH_IMAGE = { expectedInputs: [{ type: "text" as const, languages: ["en"] }, { type: "image" as const }], expectedOutputs: EN.expectedOutputs };

export async function deviceStatus(image = false): Promise<DeviceStatus> {
  if (!("LanguageModel" in self)) return "missing";
  try { return (await LanguageModel.availability(image ? WITH_IMAGE : EN)) as DeviceStatus; } catch { return "unavailable"; }
}

export interface GenResult { text: string; source: "on_device" | "in_cloud"; ms: number; model?: string }

let ai: AI | null = null;
const models = new Map<string, GenerativeModel>();

function getAi(): AI {
  ai ??= getAI(getFirebaseApp(), { backend: new GoogleAIBackend() });
  return ai;
}

function model(key: string, make: (ai: AI) => GenerativeModel): GenerativeModel {
  let m = models.get(key);
  if (!m) { m = make(getAi()); models.set(key, m); }
  return m;
}

const jsonCloud = (schema: object, systemInstruction?: string, name = cloudModelName) => ({
  model: name,
  ...(systemInstruction ? { systemInstruction } : {}),
  generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema as Record<string, unknown> },
});

// Models are cached per system prompt: the SDK opens a new on-device session for every call using these createOptions.
function scammerDevice(system: string) {
  return model(`scammer-device:${system}`, (a) => getGenerativeModel(a, {
    mode: InferenceMode.ONLY_ON_DEVICE,
    onDeviceParams: {
      createOptions: { ...EN, initialPrompts: [{ role: "system", content: system }] } as never,
      promptOptions: { responseConstraint: scammerSchema },
    },
  }));
}

function scammerCloud(system: string, name: string) {
  // A chat can't wait long: after 15 s the turn falls back to the scripted line (see play.ts).
  return model(`scammer-cloud:${name}:${system}`, (a) => getGenerativeModel(a, { mode: InferenceMode.ONLY_IN_CLOUD, inCloudParams: jsonCloud(scammerSchema, system, name) }, { timeout: 15_000 }));
}

function observerModel() {
  return model("observer", (a) => getGenerativeModel(a, {
    mode: InferenceMode.ONLY_ON_DEVICE,
    onDeviceParams: { createOptions: EN as never, promptOptions: { responseConstraint: observerSchema } },
  }));
}

function checkModel(image: boolean) {
  return model(`check:${image}`, (a) => getGenerativeModel(a, {
    mode: InferenceMode.ONLY_ON_DEVICE,
    onDeviceParams: { createOptions: (image ? WITH_IMAGE : EN) as never, promptOptions: { responseConstraint: checkSchema } },
  }));
}

export interface CheckAnswer { text?: string; signs?: { id: string; quote: string }[]; scam_type?: string }

/** Reads a message the player received, on this computer only. image: a PNG or JPEG screenshot, base64. */
export async function checkMessage(text: string | null, image?: { mimeType: "image/png" | "image/jpeg"; data: string }): Promise<{ answer: CheckAnswer; ms: number }> {
  const t0 = performance.now();
  const res = await deviceDeadline(checkModel(!!image).generateContent(image ? [checkPrompt(null), { type: "inlineData" as const, inlineData: image }] : checkPrompt(text ?? "")));
  if (res.response.inferenceSource === "in_cloud") throw new Error("refused to run in the cloud"); // ONLY_ON_DEVICE can't, but never trust it silently
  stats.onDevice++;
  let answer: CheckAnswer = {};
  try { answer = JSON.parse(res.response.text()) as CheckAnswer; } catch { answer = {}; }
  return { answer, ms: Math.round(performance.now() - t0) };
}

/** Languages Chrome's on-device model can write (developer.chrome.com/docs/ai/get-started, Chrome 149+). */
export const ON_DEVICE_LANGS: Record<string, string> = { English: "en", Spanish: "es", Japanese: "ja", German: "de", French: "fr" };

function debriefModel(language: string, name: string) {
  const out = ON_DEVICE_LANGS[language] ?? "en";
  return model(`debrief:${out}:${name}`, (a) => getGenerativeModel(a, {
    mode: InferenceMode.PREFER_IN_CLOUD,
    inCloudParams: { model: name },
    onDeviceParams: { createOptions: { expectedInputs: [{ type: "text", languages: ["en"] }], expectedOutputs: [{ type: "text", languages: [out] }] } as never },
  }));
}

// Each drill step gets 60 s; a stalled request is retried rather than left hanging for minutes.
function drillModel(step: string, schema: object, name: string) {
  return model(`drill:${step}:${name}`, (a) => getGenerativeModel(a, { mode: InferenceMode.ONLY_IN_CLOUD, inCloudParams: jsonCloud(schema, undefined, name) }, { timeout: 60_000 }));
}

/** Must be called from a click (user activation). Starts or finishes the on-device model download. */
/** One download at a time, shared by every button that asks for it: a second caller (another page, the side panel
 *  after new text) sees the same progress. The SDK keeps the first download's promise, so after a failure the model
 *  object is dropped and the next click really starts again. */
let devicePrep: Promise<void> | null = null;
let lastProgress = -1;
const prepListeners = new Set<(p: number) => void>();
export const deviceDownloading = (): boolean => devicePrep !== null;
export function prepareDevice(onProgress: (p: number) => void): Promise<void> {
  prepListeners.add(onProgress);
  if (lastProgress >= 0) onProgress(lastProgress);
  devicePrep ??= model("device-init", (a) => getGenerativeModel(a, { mode: InferenceMode.ONLY_ON_DEVICE, onDeviceParams: { createOptions: EN as never } }))
    .initializeDeviceModel((p) => { lastProgress = p; prepListeners.forEach((f) => f(p)); })
    .catch((err: unknown) => { devicePrep = null; lastProgress = -1; models.delete("device-init"); throw err; });
  return devicePrep.finally(() => prepListeners.delete(onProgress));
}

// Google sometimes answers "high demand" (HTTP 500/503) or rate-limits (429) for a moment.
const TRANSIENT = /high demand|overloaded|try again later|abort|timed? ?out|\[(?:429|500|502|503|504)\b/i;

/** Gemini's free tier allows 15 requests a minute per model for the whole Firebase project, shared by everyone using
 *  Bait (measured 2026-11-24: "GenerateRequestsPerMinutePerProjectPerModel-FreeTier", limit 15). One person playing
 *  briskly reaches it. When Google says the quota is used up, it also says how long to wait: until then cloud calls go
 *  to a second model, which has a quota of its own. It is slower (5 to 20 s), so it is the backup, not the default. */
export const cloudBackupModel: string = import.meta.env.VITE_CLOUD_BACKUP_MODEL || "gemini-3.1-flash-lite";
const QUOTA = /\[429\b|exceeded your current quota|RESOURCE_EXHAUSTED/i;
const BUSY = /high demand|overloaded|\[(?:500|502|503)\b/i;
let mainRestsUntil = 0;
const restSeconds = (msg: string) => Math.max(5, Math.min(90, Math.ceil(Number(/retry in ([\d.]+)\s?s/i.exec(msg)?.[1] ?? 60))));
/** True while the main cloud model is at its free limit. The reply check then uses code instead of a cloud call. */
export const cloudResting = (): boolean => Date.now() < mainRestsUntil;
export class CloudBusyError extends Error {}
/** Firebase App Check (reCAPTCHA Enterprise) can refuse a browser it scores as a bot ("App attestation failed", seen
 *  2026-11-24 on automated test browsers). The SDK then stops asking for a day, so every cloud call is refused: stop
 *  sending them on this visit, and say why instead of "didn't answer". */
const APP_CHECK = /App Check token is invalid|App attestation failed|appCheck\//i;
let cloudRefused = false;
export const cloudBlocked = (): boolean => cloudRefused;
export class CloudBlockedError extends Error {}
const BLOCKED = "Google's bot check (Firebase App Check) didn't accept this browser, so Gemini in the cloud won't answer here for now.";
const busyMessage = () => cloudResting()
  ? `Bait's free Gemini quota is used up for this minute (Google allows 15 requests a minute for everyone using Bait). It frees up in about ${Math.ceil((mainRestsUntil - Date.now()) / 1000)} s.`
  : "Gemini in the cloud is busy right now (Google reported high demand). Please try again in a minute.";
type ModelFor = (name: string) => GenerativeModel;

/** An on-device call that stalls (a hot laptop, a model being reloaded) must not leave the player waiting forever:
 *  the callers fall back to the script or to code, and say so. */
export const DEVICE_TIMEOUT_MS = 60_000;
function deviceDeadline<T>(p: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`Gemini Nano took more than ${DEVICE_TIMEOUT_MS / 1000} s`)), DEVICE_TIMEOUT_MS); });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

async function run(feature: string, mode: string, m: GenerativeModel | ModelFor, payload: string, ledgerPayload = payload, attempts = 3): Promise<GenResult> {
  const cloud = mode !== "ONLY_ON_DEVICE";
  if (cloud) assertNotPrivate(payload, privateText);
  if (mode === "ONLY_IN_CLOUD" && cloudRefused) throw new CloudBlockedError(BLOCKED);
  const t0 = performance.now();
  let name = cloudResting() ? cloudBackupModel : cloudModelName;
  let switched = false;
  let res: Awaited<ReturnType<GenerativeModel["generateContent"]>>;
  for (let attempt = 1; ; attempt++) {
    const mm = typeof m === "function" ? m(name) : m;
    try { res = await (cloud ? mm.generateContent(payload) : deviceDeadline(mm.generateContent(payload))); break; } catch (err) {
      const msg = (err as Error)?.message ?? String(err);
      const status = /\[(\d{3})\b/.exec(msg)?.[1];
      // A cloud request that failed was still sent, so it belongs on the "What left this device" page too.
      if (cloud && navigator.onLine) ledger.add({ feature, mode, model: name, source: "in_cloud", payload: ledgerPayload, failed: status ? `HTTP ${status}` : "no answer" });
      if (!cloud) throw err;
      if (APP_CHECK.test(msg)) { cloudRefused = true; throw new CloudBlockedError(BLOCKED); }
      if (QUOTA.test(msg) && name === cloudModelName) mainRestsUntil = Date.now() + restSeconds(msg) * 1000;
      // The main model at its limit or overloaded: the backup has its own quota, so it is tried at once.
      if (typeof m === "function" && !switched && name === cloudModelName && (QUOTA.test(msg) || BUSY.test(msg))) {
        name = cloudBackupModel; switched = true; attempt--; continue;
      }
      if (!TRANSIENT.test(msg)) throw err;
      if (attempt < attempts && !QUOTA.test(msg)) { await new Promise((r) => setTimeout(r, attempt * 2500)); continue; }
      throw new CloudBusyError(busyMessage());
    }
  }
  const ms = Math.round(performance.now() - t0);
  const source = res.response.inferenceSource === "in_cloud" ? "in_cloud" : "on_device";
  if (source === "in_cloud") {
    stats.cloud++;
    ledger.add({ feature, mode, model: name, source, payload: ledgerPayload });
  } else stats.onDevice++;
  return { text: res.response.text(), source, ms, ...(source === "in_cloud" ? { model: name } : {}) };
}

/** Set while a practice holds a real message the person checked. Nothing from it may reach the cloud: the scammer
 *  and the reply check refuse the cloud outright, and every other cloud payload is checked for its words. */
let privateText: string | null = null;
export function holdPrivate(text: string | null): void { privateText = text; }

export async function scammerTurn(where: "on_device" | "in_cloud", system: string, prompt: string): Promise<GenResult> {
  if (where === "in_cloud" && privateText) throw new PrivacyError("this practice holds your real message, so it stays on this computer");
  if (where === "in_cloud") return run("Scammer (cloud, you consented)", "ONLY_IN_CLOUD", (n) => scammerCloud(system, n), prompt, `[system] ${system}\n\n${prompt}`, 1);
  return run("Scammer", "ONLY_ON_DEVICE", scammerDevice(system), prompt);
}

export async function observe(scammer: string, reply: string, where: "on_device" | "in_cloud"): Promise<Observation> {
  if (where === "in_cloud" && privateText) throw new PrivacyError("this practice holds your real message, so it stays on this computer");
  const prompt = observerPrompt(scammer, reply);
  // At the free limit, code reads the reply (play.ts) rather than spend the backup model's quota on it: the scammer's
  // next message needs that more, and a reply check on the slower model would make every turn wait.
  if (where === "in_cloud" && cloudResting()) throw new CloudBusyError(busyMessage());
  const m = where === "in_cloud"
    ? model("observer-cloud", (a) => getGenerativeModel(a, { mode: InferenceMode.ONLY_IN_CLOUD, inCloudParams: jsonCloud(observerSchema) }, { timeout: 12_000 }))
    : observerModel();
  // One try in the cloud: if it fails, code's own reading of the reply is used (mergeObservation in play.ts).
  const r = await run(where === "in_cloud" ? "Reply check (cloud, you consented)" : "Reply check", where === "in_cloud" ? "ONLY_IN_CLOUD" : "ONLY_ON_DEVICE", m, prompt, prompt, 1);
  const j = JSON.parse(r.text);
  const answers: ObserverAnswers = { done: j.done === true, will_do: j.will_do === true, says_no: j.says_no === true, doubts: j.doubts === true };
  return { intent: intentFromAnswers(answers, reply), reveals: Array.isArray(j.reveals) ? j.reveals : [], answers };
}

export async function debrief(payload: string, game: GameState, language: string): Promise<GenResult> {
  assertNoPlayerData(payload, game); // refuses to send anything the player typed or revealed
  if (!navigator.onLine && !(language in ON_DEVICE_LANGS)) {
    throw new Error(`offline, ${language} needs the cloud. On this computer Bait can write English, Spanish, Japanese, German or French`);
  }
  const r = await run("Debrief in your language", "PREFER_IN_CLOUD", (n) => debriefModel(language, n), payload);
  return { ...r, text: cleanDebrief(r.text) };
}

/** Three short cloud calls (outline, days, messages) on public text only. onStep reports progress for the UI. */
export interface DrillProgress { alert: string; outline?: DrillOutline; plan?: DrillPlan; lines?: DrillLines }

/** progress keeps finished steps, so "Try again" after a failure continues from the step that failed. */
export async function makeDrill(alert: string, onStep: (step: number, label: string) => void = () => {}, progress: DrillProgress = { alert }): Promise<ReturnType<typeof assembleDrill>> {
  if (!cloudConfigured()) throw new Error("Cloud features are not set up on this copy of Bait.");
  const ask = async <T>(step: number, label: string, schema: object, payload: string): Promise<T> => {
    onStep(step, label);
    const r = await run(`New drill (${step}/3): ${label.toLowerCase()}`, "ONLY_IN_CLOUD", (n) => drillModel(String(step), schema, n), payload);
    try { return JSON.parse(r.text) as T; } catch { throw new Error(`step ${step} came back incomplete. Please try again.`); }
  };
  if (progress.alert !== alert) { progress.alert = alert; delete progress.outline; delete progress.plan; delete progress.lines; }
  progress.outline ??= await ask<DrillOutline>(1, "Reading the alert", outlineSchema, outlinePrompt(alert));
  progress.plan ??= await ask<DrillPlan>(2, "Planning the days", planSchema, planPrompt(alert, progress.outline));
  progress.lines ??= await ask<DrillLines>(3, "Writing the messages", linesSchema, linesPrompt(progress.outline, progress.plan));
  return assembleDrill(progress.outline, progress.plan, progress.lines);
}

/** Developer probe (eval page only): one cloud call with a chosen model and optional schema, outside the ledger. */
export async function cloudProbe(modelName: string, payload: string, schema?: object): Promise<{ ok: boolean; ms: number; chars?: number; error?: string }> {
  const t0 = performance.now();
  const generationConfig = schema ? { responseMimeType: "application/json", responseJsonSchema: schema as Record<string, unknown> } : { responseMimeType: "application/json" };
  try {
    const r = await getGenerativeModel(getAi(), { mode: InferenceMode.ONLY_IN_CLOUD, inCloudParams: { model: modelName, generationConfig } }).generateContent(payload);
    return { ok: true, ms: Math.round(performance.now() - t0), chars: r.response.text().length };
  } catch (e) { return { ok: false, ms: Math.round(performance.now() - t0), error: String((e as Error).message).slice(0, 200) }; }
}

