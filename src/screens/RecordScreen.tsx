import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, Mic, Square } from "lucide-react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useStore } from "../store";
import { formatDuration } from "../lib/format";
import { processMeeting, transcribeAudio } from "../lib/processing";
import { useRecordingClock } from "../lib/useRecordingClock";
import LevelMeter from "../components/LevelMeter";
import { useToast } from "../components/Toast";
import { languageLabel, providerLabel } from "../lib/providerCatalog";
import type { Meeting } from "../types";
import "./RecordScreen.css";

/** Events emitted by the Rust recorder (src-tauri/src/audio.rs) roughly every 100ms. */
const MIC_LEVEL_EVENT = "recording://mic-level";
const SYSTEM_LEVEL_EVENT = "recording://system-level";

/** localStorage key the Transcript/Meeting toggle persists to. Defaults to Meeting. */
const RECORD_MODE_KEY = "meetify.recordMode";

type RecordMode = "transcript" | "meeting";

/** Shape returned by the `stop_recording` Tauri command. */
interface StopRecordingResult {
  mic_path: string;
  system_path: string;
  duration_sec: number;
}

/** Result of a Transcript-mode transcription attempt, driving the in-screen result panel. */
type TranscriptResult =
  | { status: "loading" }
  | { status: "done"; text: string }
  | { status: "error"; message: string };

/** Best-effort human-readable message from a rejected `invoke()` call. */
function describeError(err: unknown, fallback: string): string {
  if (typeof err === "string" && err.trim()) return err;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function loadRecordMode(): RecordMode {
  if (typeof window === "undefined") return "meeting";
  return window.localStorage.getItem(RECORD_MODE_KEY) === "transcript" ? "transcript" : "meeting";
}

export default function RecordScreen() {
  const [mode, setMode] = useState<RecordMode>(loadRecordMode);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [systemLevel, setSystemLevel] = useState(0);
  const [transcriptResult, setTranscriptResult] = useState<TranscriptResult | null>(null);
  const settings = useStore((s) => s.settings);
  const upsertMeeting = useStore((s) => s.upsertMeeting);
  const navigate = useNavigate();
  const toast = useToast();

  // Only the desktop app can record — a plain browser `yarn dev` session has
  // no access to the Tauri commands that talk to cpal.
  const desktop = isTauri();

  const elapsed = useRecordingClock(recording);

  const meetingIdRef = useRef<string | null>(null);
  const unlistenRef = useRef<UnlistenFn | null>(null);
  const unlistenSystemRef = useRef<UnlistenFn | null>(null);
  const resultPanelRef = useRef<HTMLDivElement | null>(null);

  // Transcript-mode-only: the temp recording awaiting transcription/retry,
  // and its id (so it can be deleted via `delete_recording` once the user
  // is done with the result panel, or a new recording starts).
  const pendingMicPathRef = useRef<string | null>(null);
  const pendingRecordingIdRef = useRef<string | null>(null);

  // Belt-and-braces cleanup if the component unmounts mid-recording (e.g.
  // the user navigates away via keyboard shortcut).
  useEffect(() => {
    return () => {
      unlistenRef.current?.();
      unlistenRef.current = null;
      unlistenSystemRef.current?.();
      unlistenSystemRef.current = null;
    };
  }, []);

  // Focus the result panel as soon as it appears so it's immediately
  // keyboard-reachable (Escape to dismiss, Tab to Copy/Done or Retry/Dismiss).
  useEffect(() => {
    if (transcriptResult) {
      resultPanelRef.current?.focus();
    }
  }, [transcriptResult]);

  function handleModeChange(next: RecordMode) {
    if (modeToggleDisabled || next === mode) return;
    setMode(next);
    window.localStorage.setItem(RECORD_MODE_KEY, next);
  }

  /** Best-effort delete of the Transcript-mode temp recording via the Rust `delete_recording` command. */
  async function discardPendingRecording() {
    const id = pendingRecordingIdRef.current;
    pendingRecordingIdRef.current = null;
    pendingMicPathRef.current = null;
    if (id && desktop) {
      try {
        await invoke("delete_recording", { meetingId: id });
      } catch {
        // Best-effort cleanup only — nothing useful for the user to do here.
      }
    }
  }

  async function runTranscription(micPath: string) {
    if (!settings) {
      setTranscriptResult({ status: "error", message: "Settings haven't finished loading yet." });
      return;
    }

    setTranscriptResult({ status: "loading" });
    try {
      const { text } = await transcribeAudio(micPath, settings.defaultLanguage, settings);
      setTranscriptResult({ status: "done", text });

      // Auto-copy as soon as the transcript appears.
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(text);
          toast.show("Copied", "success");
        } catch {
          // Clipboard access can fail (e.g. permissions); the user can still
          // hit the Copy button explicitly.
        }
      }
    } catch (err) {
      setTranscriptResult({
        status: "error",
        message: describeError(err, "Couldn't transcribe the recording."),
      });
    }
  }

  function handleRetryTranscript() {
    const micPath = pendingMicPathRef.current;
    if (micPath) void runTranscription(micPath);
  }

  async function handleCopyTranscript() {
    if (!transcriptResult || transcriptResult.status !== "done") return;
    try {
      await navigator.clipboard.writeText(transcriptResult.text);
      toast.show("Copied", "success");
    } catch {
      toast.show("Couldn't copy to clipboard.", "error");
    }
  }

  async function handleCloseTranscriptPanel() {
    setTranscriptResult(null);
    await discardPendingRecording();
  }

  async function handleStart() {
    if (!desktop || busy) return;
    setBusy(true);

    // Leaving a Transcript-mode result panel open and starting a fresh
    // recording should discard whatever temp audio was still sitting there.
    if (transcriptResult) {
      setTranscriptResult(null);
      await discardPendingRecording();
    }

    const id = crypto.randomUUID();
    try {
      await invoke<string>("start_recording", { meetingId: id, captureSystem: mode === "meeting" });
      const un = await listen<number>(MIC_LEVEL_EVENT, (event) => {
        setMicLevel(event.payload);
      });
      unlistenRef.current = un;
      const unSystem = await listen<number>(SYSTEM_LEVEL_EVENT, (event) => {
        setSystemLevel(event.payload);
      });
      unlistenSystemRef.current = unSystem;
      meetingIdRef.current = id;
      setMicLevel(0);
      setSystemLevel(0);
      setRecording(true);
    } catch (err) {
      toast.show(describeError(err, "Couldn't start recording — check microphone access."), "error");
      meetingIdRef.current = null;
      setRecording(false);
    } finally {
      setBusy(false);
    }
  }

  async function handleStop() {
    if (!desktop || busy) return;
    setBusy(true);

    unlistenRef.current?.();
    unlistenRef.current = null;
    unlistenSystemRef.current?.();
    unlistenSystemRef.current = null;

    const id = meetingIdRef.current;
    meetingIdRef.current = null;

    try {
      const res = await invoke<StopRecordingResult>("stop_recording");
      setRecording(false);
      setMicLevel(0);
      setSystemLevel(0);

      if (!id) return;

      if (mode === "meeting") {
        const capturedAt = Date.now();
        const meeting: Meeting = {
          id,
          title: `Meeting – ${new Date(capturedAt).toLocaleString()}`,
          createdAt: capturedAt,
          durationSec: res.duration_sec,
          language: settings?.defaultLanguage ?? "auto",
          status: "processing",
          audio: { micPath: res.mic_path, systemPath: res.system_path },
          transcript: [],
          summary: null,
        };
        await upsertMeeting(meeting);
        // Fire-and-forget: kick off the real transcription + summarization
        // (+ AI title) pipeline without blocking navigation. The store is
        // reactive, so Library/Detail screens update in place as it
        // progresses, including once the AI title lands.
        if (settings) {
          void processMeeting(meeting, settings, upsertMeeting);
        }
        navigate("/library");
      } else {
        // Transcript mode: never touches the store — transcribe in place
        // and show the result panel right here on the Record screen.
        pendingRecordingIdRef.current = id;
        pendingMicPathRef.current = res.mic_path;
        void runTranscription(res.mic_path);
      }
    } catch (err) {
      setRecording(false);
      setMicLevel(0);
      toast.show(describeError(err, "Couldn't save the recording."), "error");
    } finally {
      setBusy(false);
    }
  }

  function handleToggle() {
    if (recording) {
      void handleStop();
    } else {
      void handleStart();
    }
  }

  const displayedMicLevel = recording ? micLevel : 0;
  const displayedSystemLevel = recording ? systemLevel : 0;
  const buttonDisabled = !desktop || busy;
  const modeToggleDisabled = busy || recording || transcriptResult !== null;

  return (
    <div className="record-screen">
      <div className="record-screen__mode-toggle" role="radiogroup" aria-label="Recording mode">
        <button
          type="button"
          role="radio"
          aria-checked={mode === "transcript"}
          className={`record-screen__mode-btn${mode === "transcript" ? " is-active" : ""}`}
          onClick={() => handleModeChange("transcript")}
          disabled={modeToggleDisabled}
        >
          Transcript
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={mode === "meeting"}
          className={`record-screen__mode-btn${mode === "meeting" ? " is-active" : ""}`}
          onClick={() => handleModeChange("meeting")}
          disabled={modeToggleDisabled}
        >
          Meeting
        </button>
      </div>

      <div className="record-screen__state" role="status">
        <span
          className={`record-screen__state-dot${recording ? " is-recording" : ""}`}
          aria-hidden="true"
        />
        <span>{recording ? "Recording" : "Ready"}</span>
      </div>

      <div className="record-screen__timer" aria-live="polite" aria-atomic="true">
        {formatDuration(elapsed)}
      </div>

      <button
        type="button"
        className={`record-screen__button${recording ? " is-recording" : ""}`}
        onClick={handleToggle}
        disabled={buttonDisabled}
        aria-pressed={recording}
        aria-label={recording ? "Stop recording" : "Start recording"}
      >
        <span className="record-screen__button-ring" aria-hidden="true" />
        {recording ? (
          <Square
            className="record-screen__button-icon"
            size={26}
            strokeWidth={2}
            fill="currentColor"
            aria-hidden="true"
          />
        ) : (
          <Mic className="record-screen__button-icon" size={32} strokeWidth={2} aria-hidden="true" />
        )}
      </button>

      <div className="record-screen__meters">
        <LevelMeter level={displayedMicLevel} label="Mic" />
        {mode === "meeting" &&
          (desktop ? (
            <LevelMeter level={displayedSystemLevel} label="System" />
          ) : (
            <div className="record-screen__system-row">
              <LevelMeter level={0} label="System" />
              <span className="record-screen__soon-badge">Desktop only</span>
            </div>
          ))}
      </div>

      {mode === "transcript" && transcriptResult && (
        <div
          className="transcript-result"
          role="dialog"
          aria-label="Transcript result"
          tabIndex={-1}
          ref={resultPanelRef}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              void handleCloseTranscriptPanel();
            }
          }}
        >
          {transcriptResult.status === "loading" && (
            <div className="transcript-result__loading" role="status" aria-live="polite">
              <Loader2 className="transcript-result__spinner" size={18} strokeWidth={2} aria-hidden="true" />
              <span>Transcribing…</span>
            </div>
          )}

          {transcriptResult.status === "error" && (
            <div className="transcript-result__error" role="alert">
              <p className="transcript-result__error-message">{transcriptResult.message}</p>
              <div className="transcript-result__actions">
                <button
                  type="button"
                  className="transcript-result__btn transcript-result__btn--primary"
                  onClick={handleRetryTranscript}
                >
                  Retry
                </button>
                <button
                  type="button"
                  className="transcript-result__btn"
                  onClick={() => void handleCloseTranscriptPanel()}
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {transcriptResult.status === "done" && (
            <>
              <div className="transcript-result__text">{transcriptResult.text || "(No speech detected.)"}</div>
              <div className="transcript-result__actions">
                <button
                  type="button"
                  className="transcript-result__btn"
                  onClick={() => void handleCopyTranscript()}
                >
                  Copy
                </button>
                <button
                  type="button"
                  className="transcript-result__btn transcript-result__btn--primary"
                  onClick={() => void handleCloseTranscriptPanel()}
                >
                  Done
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <div className="record-screen__meta">
        {!desktop && (
          <p className="record-screen__notice" role="alert">
            Recording runs in the meetify desktop app — launch it with{" "}
            <code>yarn tauri dev</code> to record a meeting.
          </p>
        )}

        <p className="record-screen__note">
          {mode === "meeting"
            ? "Records your microphone and the meeting's system audio."
            : "Records your microphone only, like dictation — nothing is saved to your Library."}
        </p>

        {settings && (
          <p className="record-screen__settings-line">
            {languageLabel(settings.defaultLanguage)} · {providerLabel(settings.transcribeProvider)}{" "}
            transcription
          </p>
        )}

        {mode === "meeting" && (
          <p className="record-screen__hint">
            System audio capture needs Screen Recording permission — grant it on first use in System
            Settings › Privacy &amp; Security › Screen Recording. Without it, the meeting still records
            mic-only.
          </p>
        )}
      </div>
    </div>
  );
}
