// All AI inference goes through Firebase AI Logic. One model per feature, each with its own inference mode:
//   scammer (default)   ONLY_ON_DEVICE   the player's replies never leave the device
//   scammer (consent)   ONLY_IN_CLOUD    only if the player explicitly chooses it; every request is in the ledger
//   observer            ONLY_ON_DEVICE   reads the player's reply for personal details and intent
//   debrief             PREFER_IN_CLOUD  public facts only (scenario, flags, grade, language); on-device when offline
//   drill maker         ONLY_IN_CLOUD    public alert text only
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, type GenerativeModel, type AI } from "firebase/ai";
import { cloudConfigured, cloudModelName, getFirebaseApp } from "./firebase";
import { Ledger, assertNoPlayerData } from "./engine/ledger";
import { observerPrompt, observerSchema, scammerSchema } from "./engine/prompts";
import { intentFromAnswers, type ObserverAnswers } from "./engine/backstop";
import { playbookSchema } from "./engine/ledger";
import type { GameState, Observation } from "./engine/types";

export const ledger = new Ledger();
export const stats = { onDevice: 0, cloud: 0 };

const EN = { expectedInputs: [{ type: "text" as const, languages: ["en"] }], expectedOutputs: [{ type: "text" as const, languages: ["en"] }] };

export type DeviceStatus = "available" | "downloadable" | "downloading" | "unavailable" | "missing";

export async function deviceStatus(): Promise<DeviceStatus> {
  if (!("LanguageModel" in self)) return "missing";
  try { return (await LanguageModel.availability(EN)) as DeviceStatus; } catch { return "unavailable"; }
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
  return model(`scammer-cloud:${system}`, (a) => getGenerativeModel(a, { mode: InferenceMode.ONLY_IN_CLOUD, inCloudParams: jsonCloud(scammerSchema, system) }));
}

function observerModel() {
  return model("observer", (a) => getGenerativeModel(a, {
    mode: InferenceMode.ONLY_ON_DEVICE,
    onDeviceParams: { createOptions: EN as never, promptOptions: { responseConstraint: observerSchema } },
  }));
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

function drillModel() {
  return model("drill", (a) => getGenerativeModel(a, { mode: InferenceMode.ONLY_IN_CLOUD, inCloudParams: jsonCloud(playbookSchema) }));
}

/** Must be called from a click (user activation). Starts or finishes the on-device model download. */
export async function prepareDevice(onProgress: (p: number) => void): Promise<void> {
  await model("device-init", (a) => getGenerativeModel(a, { mode: InferenceMode.ONLY_ON_DEVICE, onDeviceParams: { createOptions: EN as never } }))
    .initializeDeviceModel(onProgress);
}

async function run(feature: string, mode: string, m: GenerativeModel, payload: string, ledgerPayload = payload): Promise<GenResult> {
  const t0 = performance.now();
  const res = await m.generateContent(payload);
  const ms = Math.round(performance.now() - t0);
  const source = res.response.inferenceSource === "in_cloud" ? "in_cloud" : "on_device";
  if (source === "in_cloud") {
    stats.cloud++;
    ledger.add({ feature, mode, model: cloudModelName, source, payload: ledgerPayload });
  } else stats.onDevice++;
  return { text: res.response.text(), source, ms };
}

export async function scammerTurn(where: "on_device" | "in_cloud", system: string, prompt: string): Promise<GenResult> {
  if (where === "in_cloud") return run("Scammer (cloud, you consented)", "ONLY_IN_CLOUD", scammerCloud(system), prompt, `[system] ${system}\n\n${prompt}`);
  return run("Scammer", "ONLY_ON_DEVICE", scammerDevice(system), prompt);
}

export async function observe(scammer: string, reply: string, where: "on_device" | "in_cloud"): Promise<Observation> {
  const prompt = observerPrompt(scammer, reply);
  const m = where === "in_cloud"
    ? model("observer-cloud", (a) => getGenerativeModel(a, { mode: InferenceMode.ONLY_IN_CLOUD, inCloudParams: jsonCloud(observerSchema) }))
    : observerModel();
  const r = await run(where === "in_cloud" ? "Reply check (cloud, you consented)" : "Reply check", where === "in_cloud" ? "ONLY_IN_CLOUD" : "ONLY_ON_DEVICE", m, prompt);
  const j = JSON.parse(r.text);
  const answers: ObserverAnswers = { done: j.done === true, will_do: j.will_do === true, says_no: j.says_no === true, doubts: j.doubts === true };
  return { intent: intentFromAnswers(answers, reply), reveals: Array.isArray(j.reveals) ? j.reveals : [], answers };
}

export async function debrief(payload: string, game: GameState, language: string): Promise<GenResult> {
  assertNoPlayerData(payload, game); // refuses to send anything the player typed or revealed
  if (!navigator.onLine && !(language in ON_DEVICE_LANGS)) {
    throw new Error(`offline, ${language} needs the cloud. On this computer Bait can write English, Spanish, Japanese, German or French`);
  }
  return run("Debrief in your language", "PREFER_IN_CLOUD", debriefModel(language), payload);
}

export async function makeDrill(payload: string): Promise<GenResult> {
  if (!cloudConfigured()) throw new Error("Cloud features are not set up on this copy of Bait.");
  return run("New drill from an alert", "ONLY_IN_CLOUD", drillModel(), payload);
}
