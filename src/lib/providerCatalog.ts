import type { Language, Provider } from "../types";

export interface ProviderOption<P extends Provider = Provider> {
  value: P;
  label: string;
  models: string[];
}

export const LANGUAGES: { value: Language; label: string }[] = [
  { value: "en", label: "English" },
  { value: "bn", label: "Bangla" },
  { value: "bn-en", label: "Bangla + English" },
  { value: "auto", label: "Auto-detect" },
];

export const TRANSCRIBE_PROVIDERS: ProviderOption<Provider>[] = [
  { value: "openai", label: "OpenAI", models: ["gpt-4o-transcribe", "whisper-1"] },
  { value: "gemini", label: "Gemini", models: ["gemini-2.5-flash", "gemini-2.5-pro"] },
  { value: "elevenlabs", label: "ElevenLabs", models: ["scribe_v1"] },
];

export const SUMMARY_PROVIDERS: ProviderOption<Exclude<Provider, "elevenlabs">>[] = [
  { value: "openai", label: "OpenAI", models: ["gpt-4o", "gpt-4o-mini"] },
  { value: "gemini", label: "Gemini", models: ["gemini-2.5-flash", "gemini-2.5-pro"] },
];

/** Returns the model list for `provider` within `list`, or an empty array if not found. */
export function modelsFor<P extends Provider>(list: ProviderOption<P>[], provider: P): string[] {
  return list.find((p) => p.value === provider)?.models ?? [];
}

/** Returns the human-readable label for a language, sourced from `LANGUAGES`. */
export function languageLabel(l: Language): string {
  return LANGUAGES.find((entry) => entry.value === l)?.label ?? l;
}

/** Returns the human-readable label for a provider, sourced from `TRANSCRIBE_PROVIDERS`. */
export function providerLabel(p: Provider): string {
  return TRANSCRIBE_PROVIDERS.find((entry) => entry.value === p)?.label ?? p;
}
