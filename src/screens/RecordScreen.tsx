import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Mic, Square } from "lucide-react";
import { useStore } from "../store";
import { formatDuration } from "../lib/format";
import { useRecordingClock } from "../lib/useRecordingClock";
import LevelMeter from "../components/LevelMeter";
import type { Language, Meeting, Provider } from "../types";
import "./RecordScreen.css";

const LANGUAGE_LABEL: Record<Language, string> = {
  en: "English",
  bn: "Bangla",
  "bn-en": "Bangla + English",
  auto: "Auto-detect",
};

const PROVIDER_LABEL: Record<Provider, string> = {
  openai: "OpenAI",
  gemini: "Gemini",
  elevenlabs: "ElevenLabs",
};

/**
 * Mock level for a channel at a given elapsed second. Deterministic (no
 * Math.random()) so the meters are reproducible — phase/frequency differ
 * per channel so Mic and System don't move in lockstep.
 */
function mockLevel(elapsed: number, frequency: number, phase: number, floor: number, ceiling: number): number {
  const wave = Math.abs(Math.sin(elapsed * frequency + phase));
  return floor + wave * (ceiling - floor);
}

export default function RecordScreen() {
  const [recording, setRecording] = useState(false);
  const settings = useStore((s) => s.settings);
  const upsertMeeting = useStore((s) => s.upsertMeeting);
  const navigate = useNavigate();

  const elapsed = useRecordingClock(recording);

  const micLevel = recording ? mockLevel(elapsed, 0.9, 0, 0.08, 0.95) : 0;
  const systemLevel = recording ? mockLevel(elapsed, 0.6, 1.4, 0.05, 0.7) : 0;

  function handleToggle() {
    if (!recording) {
      setRecording(true);
      return;
    }

    // Real time reads are fine here: this is an event-handler, not module scope.
    const capturedAt = Date.now();
    const id = crypto.randomUUID();
    const meeting: Meeting = {
      id,
      title: `Meeting – ${new Date(capturedAt).toLocaleString()}`,
      createdAt: capturedAt,
      durationSec: elapsed,
      language: settings?.defaultLanguage ?? "auto",
      status: "processing",
      audio: {
        micPath: `/mock/audio/${id}-mic.wav`,
        systemPath: `/mock/audio/${id}-system.wav`,
      },
      transcript: [],
      summary: null,
    };

    setRecording(false);
    void upsertMeeting(meeting);
    navigate("/library");
  }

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
        <LevelMeter level={micLevel} label="Mic" />
        <LevelMeter level={systemLevel} label="System" />
      </div>

      <div className="record-screen__meta">
        <p className="record-screen__note">Records your mic + system audio.</p>

        {settings && (
          <p className="record-screen__settings-line">
            {LANGUAGE_LABEL[settings.defaultLanguage]} · {PROVIDER_LABEL[settings.transcribeProvider]}{" "}
            transcription
          </p>
        )}

        <p className="record-screen__hint">
          Phase 1 preview — recording is simulated here; no audio is captured yet.
        </p>
      </div>
    </div>
  );
}
