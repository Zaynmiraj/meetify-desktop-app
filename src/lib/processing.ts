import { invoke, isTauri } from "@tauri-apps/api/core";
import { providerLabel } from "./providerCatalog";
import type { Language, Meeting, Settings, TranscriptSegment } from "../types";

/** Shape returned by the Rust `transcribe_audio` command for each segment. */
interface SegmentDto {
  start: number;
  end: number;
  text: string;
}

/** Human-readable language instruction for the summarization system prompt. */
function summaryLang(l: Language): string {
  switch (l) {
    case "en":
      return "English";
    case "bn":
      return "Bangla";
    case "bn-en":
      return "a natural mix of Bangla and English, keeping English words in English";
    case "auto":
      return "the same language as the transcript";
  }
}

/**
 * Language handling for OpenAI transcription.
 *
 * OpenAI's hosted API validates the `language` param against its officially
 * supported list and REJECTS Bengali ("bn") outright ("Language 'bn' is not
 * supported") — for both whisper-1 and gpt-4o-transcribe. So we only send a
 * `language` code for languages OpenAI accepts (English), and for Bangla we
 * instead pass a Bangla-language `prompt`, which biases the model toward
 * Bangla script (avoiding the Bangla→Gujarati mis-detection auto-detect gave)
 * without hitting the language validation.
 */
function transcribeParams(l: Language): { language: string | null; prompt: string | null } {
  switch (l) {
    case "en":
      return { language: "en", prompt: null };
    case "bn":
    case "bn-en":
      return {
        language: null,
        prompt: "নিচের অডিওটি বাংলা ভাষায় একটি কথোপকথন। কিছু ইংরেজি শব্দ থাকতে পারে।",
      };
    case "auto":
      return { language: null, prompt: null };
  }
}

/**
 * Instruction sent to Gemini alongside the audio for transcription. Gemini
 * has no `language` param like OpenAI's Whisper — instead we steer it with
 * a plain-English instruction folded into the transcription prompt (see
 * `gemini_transcribe` in `src-tauri/src/gemini.rs`).
 */
function geminiTranscribeInstruction(l: Language): string {
  switch (l) {
    case "en":
      return "The audio is in English.";
    case "bn":
      return "The audio is in Bangla. Write the transcript in Bangla script (বাংলা) — do NOT romanize or use Latin/English letters for Bangla words. Only keep genuinely English words (e.g. proper nouns like 'Hello') in English.";
    case "bn-en":
      return "The audio mixes Bangla and English. Write the Bangla words in Bangla script (বাংলা) and the English words in English — do NOT romanize the Bangla parts into Latin letters.";
    case "auto":
      return "Transcribe in whatever language is actually spoken, using that language's own native script (for example, Bangla must be written in Bangla script — বাংলা — never romanized into Latin letters).";
  }
}

/** Best-effort human-readable message from a rejected `invoke()` call. Never includes the API key. */
function describeError(err: unknown): string {
  if (typeof err === "string" && err.trim()) return err;
  if (err instanceof Error && err.message) return err.message;
  return "Something went wrong while processing this recording.";
}

/** Providers with a working transcription/summarization pipeline. ElevenLabs isn't wired up yet. */
type WiredProvider = "openai" | "gemini";

function isWiredProvider(p: string): p is WiredProvider {
  return p === "openai" || p === "gemini";
}

/**
 * Runs the transcription step for the given provider and returns segments in
 * the shared `SegmentDto` shape, regardless of which provider produced them.
 */
async function transcribe(
  provider: WiredProvider,
  meeting: Meeting,
  model: string,
  apiKey: string,
): Promise<SegmentDto[]> {
  if (provider === "openai") {
    // See transcribeParams: send a `language` code only for what OpenAI
    // accepts (English); steer Bangla with a Bangla `prompt` instead, since
    // the API rejects `language=bn`.
    const { language, prompt } = transcribeParams(meeting.language);
    return invoke<SegmentDto[]>("transcribe_audio", {
      audioPath: meeting.audio.micPath,
      model,
      language,
      prompt,
      apiKey,
    });
  }

  return invoke<SegmentDto[]>("gemini_transcribe", {
    audioPath: meeting.audio.micPath,
    model,
    languageInstruction: geminiTranscribeInstruction(meeting.language),
    apiKey,
  });
}

/** Runs the summarization step for the given provider. */
async function summarize(
  provider: WiredProvider,
  transcript: string,
  model: string,
  language: Language,
  apiKey: string,
): Promise<string> {
  if (provider === "openai") {
    return invoke<string>("summarize_transcript", {
      transcript,
      model,
      language: summaryLang(language),
      apiKey,
    });
  }

  return invoke<string>("gemini_summarize", {
    transcript,
    model,
    language: summaryLang(language),
    apiKey,
  });
}

/**
 * Runs the real transcription + summarization pipeline for `meeting` and
 * upserts the result (or an error state) via `upsert`. Routes to OpenAI or
 * Gemini per `settings.transcribeProvider` / `settings.summaryProvider` —
 * the two steps can use different providers (and thus different API keys).
 * ElevenLabs isn't wired up yet. Fire-and-forget safe: callers don't need to
 * await this to keep the UI responsive — the store is reactive, so any
 * screen showing this meeting updates as soon as `upsert` is called.
 */
export async function processMeeting(
  meeting: Meeting,
  settings: Settings,
  upsert: (m: Meeting) => Promise<void>,
): Promise<void> {
  if (!isTauri()) {
    throw new Error("Transcription only runs inside the meetify desktop app.");
  }

  const { transcribeProvider, summaryProvider } = settings;

  if (!isWiredProvider(transcribeProvider) || !isWiredProvider(summaryProvider)) {
    await upsert({
      ...meeting,
      status: "error",
      error: "ElevenLabs isn't wired up yet — choose OpenAI or Gemini for both transcription and summary in Settings.",
    });
    return;
  }

  const transcribeKey = settings.apiKeys[transcribeProvider];
  if (!transcribeKey || !transcribeKey.trim()) {
    await upsert({
      ...meeting,
      status: "error",
      error: `Add your ${providerLabel(transcribeProvider)} API key in Settings to transcribe.`,
    });
    return;
  }

  const summaryKey = settings.apiKeys[summaryProvider];
  if (!summaryKey || !summaryKey.trim()) {
    await upsert({
      ...meeting,
      status: "error",
      error: `Add your ${providerLabel(summaryProvider)} API key in Settings to summarize.`,
    });
    return;
  }

  await upsert({ ...meeting, status: "processing", error: undefined });

  try {
    const segs = await transcribe(transcribeProvider, meeting, settings.transcribeModel, transcribeKey);

    const transcript: TranscriptSegment[] = segs.map((s) => ({
      speaker: "You",
      start: s.start,
      end: s.end,
      text: s.text,
    }));

    const text = segs
      .map((s) => s.text)
      .join(" ")
      .trim();

    const summaryText = await summarize(summaryProvider, text, settings.summaryModel, meeting.language, summaryKey);

    await upsert({
      ...meeting,
      transcript,
      summary: { text: summaryText, transcribeProvider, summaryProvider },
      status: "done",
      error: undefined,
    });
  } catch (err) {
    await upsert({ ...meeting, status: "error", error: describeError(err) });
  }
}
