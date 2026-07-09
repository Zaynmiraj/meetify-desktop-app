import { invoke, isTauri } from "@tauri-apps/api/core";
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
 * ISO-639-1 language hint for the transcription API. Only `whisper-1` accepts
 * these hints — `gpt-4o-transcribe` rejects several (e.g. "bn") AND, without a
 * hint, has mis-detected Bangla speech as Gujarati. So when the user picks a
 * specific language we send this hint and use whisper-1 (below). `null` ⇒ let
 * the model auto-detect.
 */
function transcribeHint(l: Language): string | null {
  switch (l) {
    case "en":
      return "en";
    case "bn":
    case "bn-en":
      return "bn";
    case "auto":
      return null;
  }
}

/** Best-effort human-readable message from a rejected `invoke()` call. Never includes the API key. */
function describeError(err: unknown): string {
  if (typeof err === "string" && err.trim()) return err;
  if (err instanceof Error && err.message) return err.message;
  return "Something went wrong while processing this recording.";
}

/**
 * Runs the real OpenAI transcription + summarization pipeline for `meeting`
 * and upserts the result (or an error state) via `upsert`. Fire-and-forget
 * safe: callers don't need to await this to keep the UI responsive — the
 * store is reactive, so any screen showing this meeting updates as soon as
 * `upsert` is called.
 */
export async function processMeeting(
  meeting: Meeting,
  settings: Settings,
  upsert: (m: Meeting) => Promise<void>,
): Promise<void> {
  if (!isTauri()) {
    throw new Error("Transcription only runs inside the meetify desktop app.");
  }

  if (settings.transcribeProvider !== "openai" || settings.summaryProvider !== "openai") {
    await upsert({
      ...meeting,
      status: "error",
      error: "Only OpenAI is wired up so far — set the transcription/summary provider to OpenAI in Settings.",
    });
    return;
  }

  const key = settings.apiKeys.openai;
  if (!key || !key.trim()) {
    await upsert({
      ...meeting,
      status: "error",
      error: "Add your OpenAI API key in Settings to transcribe.",
    });
    return;
  }

  await upsert({ ...meeting, status: "processing", error: undefined });

  try {
    // Bangla must transcribe as Bangla. gpt-4o-transcribe rejects the "bn"
    // hint and, on auto-detect, has confused Bangla for Gujarati — so when the
    // user has chosen a specific language, use whisper-1 (which accepts the
    // hint) with that hint. For "auto" we honor the configured model and let
    // it detect. The summary's output language still follows the user's
    // selection via `summaryLang` below.
    const hint = transcribeHint(meeting.language);
    const model = hint ? "whisper-1" : settings.transcribeModel;
    const segs = await invoke<SegmentDto[]>("transcribe_audio", {
      audioPath: meeting.audio.micPath,
      model,
      language: hint,
      apiKey: key,
    });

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

    const summaryText = await invoke<string>("summarize_transcript", {
      transcript: text,
      model: settings.summaryModel,
      language: summaryLang(meeting.language),
      apiKey: key,
    });

    await upsert({
      ...meeting,
      transcript,
      summary: { text: summaryText, transcribeProvider: "openai", summaryProvider: "openai" },
      status: "done",
      error: undefined,
    });
  } catch (err) {
    await upsert({ ...meeting, status: "error", error: describeError(err) });
  }
}
