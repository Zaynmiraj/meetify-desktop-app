import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Mic, Square } from "lucide-react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useStore } from "../store";
import { formatDuration } from "../lib/format";
import { processMeeting } from "../lib/processing";
import { useRecordingClock } from "../lib/useRecordingClock";
import LevelMeter from "../components/LevelMeter";
import { useToast } from "../components/Toast";
import { languageLabel, providerLabel } from "../lib/providerCatalog";
import type { Meeting } from "../types";
import "./RecordScreen.css";

/** Events emitted by the Rust recorder (src-tauri/src/audio.rs) roughly every 100ms. */
const MIC_LEVEL_EVENT = "recording://mic-level";
const SYSTEM_LEVEL_EVENT = "recording://system-level";

/** Shape returned by the `stop_recording` Tauri command. */
interface StopRecordingResult {
  mic_path: string;
  system_path: string;
  duration_sec: number;
}

/** Best-effort human-readable message from a rejected `invoke()` call. */
function describeError(err: unknown, fallback: string): string {
  if (typeof err === "string" && err.trim()) return err;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export default function RecordScreen() {
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [systemLevel, setSystemLevel] = useState(0);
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

  async function handleStart() {
    if (!desktop || busy) return;
    setBusy(true);

    const id = crypto.randomUUID();
    try {
      await invoke<string>("start_recording", { meetingId: id });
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

      if (id) {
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
        // pipeline without blocking navigation. The store is reactive, so
        // Library/Detail screens update in place as it progresses.
        if (settings) {
          void processMeeting(meeting, settings, upsertMeeting);
        }
        navigate("/library");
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

  return (
    <div className="record-screen">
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
        {desktop ? (
          <LevelMeter level={displayedSystemLevel} label="System" />
        ) : (
          <div className="record-screen__system-row">
            <LevelMeter level={0} label="System" />
            <span className="record-screen__soon-badge">Desktop only</span>
          </div>
        )}
      </div>

      <div className="record-screen__meta">
        {!desktop && (
          <p className="record-screen__notice" role="alert">
            Recording runs in the meetify desktop app — launch it with{" "}
            <code>yarn tauri dev</code> to record a meeting.
          </p>
        )}

        <p className="record-screen__note">Records your microphone and the meeting&apos;s system audio.</p>

        {settings && (
          <p className="record-screen__settings-line">
            {languageLabel(settings.defaultLanguage)} · {providerLabel(settings.transcribeProvider)}{" "}
            transcription
          </p>
        )}

        <p className="record-screen__hint">
          System audio capture needs Screen Recording permission — grant it on first use in System
          Settings › Privacy &amp; Security › Screen Recording. Without it, the meeting still records
          mic-only.
        </p>
      </div>
    </div>
  );
}
