import { SUMMARY_PROVIDERS, TRANSCRIBE_PROVIDERS, modelsFor } from "./providerCatalog";

test("SUMMARY_PROVIDERS never offers elevenlabs", () => {
  const values: string[] = SUMMARY_PROVIDERS.map((p) => p.value);
  expect(values.includes("elevenlabs")).toBe(false);
});

test("TRANSCRIBE_PROVIDERS includes all three providers", () => {
  const values = TRANSCRIBE_PROVIDERS.map((p) => p.value).sort();
  expect(values).toEqual(["elevenlabs", "gemini", "openai"]);
});

test("modelsFor returns a non-empty model list for a known provider", () => {
  expect(modelsFor(TRANSCRIBE_PROVIDERS, "openai").length).toBeGreaterThan(0);
});
