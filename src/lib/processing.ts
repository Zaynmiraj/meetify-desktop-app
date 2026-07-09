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
    // Deliberately never send a language hint to the transcription API:
    // OpenAI's ISO-639-1 language hint (e.g. "bn") is rejected outright by
    // gpt-4o-transcribe ("Language 'bn' is not supported"), and dropping it
    // lets OpenAI auto-detect — which correctly handles English, Bangla,
    // and mixed Bangla+English. The summary's output language still
    // follows the user's selection via `summaryLang` below.
    const segs = await invoke<SegmentDto[]>("transcribe_audio", {
      audioPath: meeting.audio.micPath,
      model: settings.transcribeModel,
      language: null,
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
