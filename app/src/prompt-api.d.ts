// Minimal typings for Chrome's built-in Prompt API (LanguageModel global).
type LMAvailability = "unavailable" | "downloadable" | "downloading" | "available";
interface LMExpected { type: "text" | "image" | "audio"; languages?: string[] }
interface LMOptions {
  expectedInputs?: LMExpected[];
  expectedOutputs?: LMExpected[];
  monitor?: (m: EventTarget) => void;
}
interface LMSession { prompt(input: string): Promise<string>; destroy(): void }
declare const LanguageModel: {
  availability(opts?: LMOptions): Promise<LMAvailability>;
  create(opts?: LMOptions): Promise<LMSession>;
};
