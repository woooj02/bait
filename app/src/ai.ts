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

export interface GenResult { text: string; source: "on_device" | "in_cloud"; ms: number }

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

const jsonCloud = (schema: object, systemInstruction?: string) => ({
  model: cloudModelName,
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

function scammerCloud(system: string) {
  // A chat can't wait long: after 15 s the turn falls back to the scripted line (see play.ts).
  return model(`scammer-cloud:${system}`, (a) => getGenerativeModel(a, { mode: InferenceMode.ONLY_IN_CLOUD, inCloudParams: jsonCloud(scammerSchema, system) }, { timeout: 15_000 }));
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

function debriefModel(language: string) {
  const out = ON_DEVICE_LANGS[language] ?? "en";
  return model(`debrief:${out}`, (a) => getGenerativeModel(a, {
    mode: InferenceMode.PREFER_IN_CLOUD,
    inCloudParams: { model: cloudModelName },
    onDeviceParams: { createOptions: { expectedInputs: [{ type: "text", languages: ["en"] }], expectedOutputs: [{ type: "text", languages: [out] }] } as never },
  }));
}

// Each drill step gets 60 s; a stalled request is retried rather than left hanging for minutes.
function drillModel(step: string, schema: object) {
  return model(`drill:${step}`, (a) => getGenerativeModel(a, { mode: InferenceMode.ONLY_IN_CLOUD, inCloudParams: jsonCloud(schema) }, { timeout: 60_000 }));
}

/** Must be called from a click (user activation). Starts or finishes the on-device model download. */
export async function prepareDevice(onProgress: (p: number) => void): Promise<void> {
  await model("device-init", (a) => getGenerativeModel(a, { mode: InferenceMode.ONLY_ON_DEVICE, onDeviceParams: { createOptions: EN as never } }))
    .initializeDeviceModel(onProgress);
}

// Google sometimes answers "high demand" (HTTP 500/503) or rate-limits (429) for a moment.
const TRANSIENT = /high demand|overloaded|try again later|abort|timed? ?out|\[(?:429|500|502|503|504)\b/i;

/** An on-device call that stalls (a hot laptop, a model being reloaded) must not leave the player waiting forever:
 *  the callers fall back to the script or to code, and say so. */
export const DEVICE_TIMEOUT_MS = 60_000;
function deviceDeadline<T>(p: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`Gemini Nano took more than ${DEVICE_TIMEOUT_MS / 1000} s`)), DEVICE_TIMEOUT_MS); });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

async function run(feature: string, mode: string, m: GenerativeModel, payload: string, ledgerPayload = payload, attempts = 3): Promise<GenResult> {
  if (mode !== "ONLY_ON_DEVICE") assertNotPrivate(payload, privateText);
  const t0 = performance.now();
  let res: Awaited<ReturnType<GenerativeModel["generateContent"]>>;
  for (let attempt = 1; ; attempt++) {
    try { res = await (mode === "ONLY_ON_DEVICE" ? deviceDeadline(m.generateContent(payload)) : m.generateContent(payload)); break; } catch (err) {
      const msg = (err as Error)?.message ?? String(err);
      const status = /\[(\d{3})\b/.exec(msg)?.[1];
      // A cloud request that failed was still sent, so it belongs on the "What left this device" page too.
      if (mode !== "ONLY_ON_DEVICE" && navigator.onLine) ledger.add({ feature, mode, model: cloudModelName, source: "in_cloud", payload: ledgerPayload, failed: status ? `HTTP ${status}` : "no answer" });
      if (mode === "ONLY_ON_DEVICE" || !TRANSIENT.test(msg)) throw err;
      if (attempt < attempts) { await new Promise((r) => setTimeout(r, attempt * 2500)); continue; }
      throw new Error("Gemini in the cloud is busy right now (Google reported high demand). Please try again in a minute.");
    }
  }
  const ms = Math.round(performance.now() - t0);
  const source = res.response.inferenceSource === "in_cloud" ? "in_cloud" : "on_device";
  if (source === "in_cloud") {
    stats.cloud++;
    ledger.add({ feature, mode, model: cloudModelName, source, payload: ledgerPayload });
  } else stats.onDevice++;
  return { text: res.response.text(), source, ms };
}

/** Set while a practice holds a real message the person checked. Nothing from it may reach the cloud: the scammer
 *  and the reply check refuse the cloud outright, and every other cloud payload is checked for its words. */
let privateText: string | null = null;
export function holdPrivate(text: string | null): void { privateText = text; }

export async function scammerTurn(where: "on_device" | "in_cloud", system: string, prompt: string): Promise<GenResult> {
  if (where === "in_cloud" && privateText) throw new PrivacyError("this practice holds your real message, so it stays on this computer");
  if (where === "in_cloud") return run("Scammer (cloud, you consented)", "ONLY_IN_CLOUD", scammerCloud(system), prompt, `[system] ${system}\n\n${prompt}`, 1);
  return run("Scammer", "ONLY_ON_DEVICE", scammerDevice(system), prompt);
}

export async function observe(scammer: string, reply: string, where: "on_device" | "in_cloud"): Promise<Observation> {
  if (where === "in_cloud" && privateText) throw new PrivacyError("this practice holds your real message, so it stays on this computer");
  const prompt = observerPrompt(scammer, reply);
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
  const r = await run("Debrief in your language", "PREFER_IN_CLOUD", debriefModel(language), payload);
  return { ...r, text: cleanDebrief(r.text) };
}

/** Three short cloud calls (outline, days, messages) on public text only. onStep reports progress for the UI. */
export interface DrillProgress { alert: string; outline?: DrillOutline; plan?: DrillPlan; lines?: DrillLines }

/** progress keeps finished steps, so "Try again" after a failure continues from the step that failed. */
export async function makeDrill(alert: string, onStep: (step: number, label: string) => void = () => {}, progress: DrillProgress = { alert }): Promise<ReturnType<typeof assembleDrill>> {
  if (!cloudConfigured()) throw new Error("Cloud features are not set up on this copy of Bait.");
  const ask = async <T>(step: number, label: string, schema: object, payload: string): Promise<T> => {
    onStep(step, label);
    const r = await run(`New drill (${step}/3): ${label.toLowerCase()}`, "ONLY_IN_CLOUD", drillModel(String(step), schema), payload);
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

