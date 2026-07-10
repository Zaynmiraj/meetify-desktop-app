import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Pause, Play } from "lucide-react";
import { convertFileSrc, isTauri } from "@tauri-apps/api/core";
import { formatDuration } from "../lib/format";
import type { Meeting } from "../types";

interface AudioPlayerProps {
  meeting: Meeting;
}

type Track = "mic" | "system";

/**
 * Meeting audio transport: play/pause, scrubber, Mic/System toggle.
 *
 * In the desktop app this really plays the recorded WAV file(s) via Tauri's
 * asset protocol. In a plain browser session (`yarn dev`, no Tauri runtime)
 * there are no real files the webview can reach, so it falls back to a
 * static, clearly-labeled preview of the same control surface instead of
 * attempting (and failing) to load a local path.
 */
export default function AudioPlayer({ meeting }: AudioPlayerProps) {
  if (!isTauri()) {
    return <AudioPlayerPreview meeting={meeting} />;
  }
  return <AudioPlayerReal meeting={meeting} />;
}

function AudioPlayerReal({ meeting }: AudioPlayerProps) {
  const [track, setTrack] = useState<Track>("mic");
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(meeting.durationSec);
  const [error, setError] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);

  const hasSystem = Boolean(meeting.audio.systemPath);
  const path = track === "system" ? meeting.audio.systemPath : meeting.audio.micPath;
  const hasSource = Boolean(path);
  const src = hasSource ? convertFileSrc(path) : undefined;

  // New source (track switch, or a different meeting) — drop stale
  // transport state from whatever was previously loaded/playing.
  useEffect(() => {
    setError(false);
    setPlaying(false);
    setCurrentTime(0);
    setDuration(meeting.durationSec);
  }, [src, meeting.durationSec]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleTimeUpdate = () => setCurrentTime(audio.currentTime);
    const handleLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const handleEnded = () => {
      setPlaying(false);
      setCurrentTime(0);
    };
    const handleError = () => {
      setPlaying(false);
      setError(true);
    };

    audio.addEventListener("timeupdate", handleTimeUpdate);
    audio.addEventListener("loadedmetadata", handleLoadedMetadata);
    audio.addEventListener("ended", handleEnded);
    audio.addEventListener("error", handleError);

    return () => {
      audio.removeEventListener("timeupdate", handleTimeUpdate);
      audio.removeEventListener("loadedmetadata", handleLoadedMetadata);
      audio.removeEventListener("ended", handleEnded);
      audio.removeEventListener("error", handleError);
      audio.pause();
    };
  }, []);

  function togglePlay() {
    const audio = audioRef.current;
    if (!audio || !hasSource || error) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
      return;
    }
    audio
      .play()
      .then(() => setPlaying(true))
      .catch(() => setError(true));
  }

  function handleSeek(e: ChangeEvent<HTMLInputElement>) {
    const audio = audioRef.current;
    const value = Number(e.target.value);
    setCurrentTime(value);
    if (audio) audio.currentTime = value;
  }

  const controlsDisabled = !hasSource || error;

  return (
    <div className="audio-player-mock" aria-label="Audio player">
      <audio ref={audioRef} src={src} preload="metadata" style={{ display: "none" }} />

      <div className="audio-player-mock__row">
        <button
          type="button"
          className="audio-player-mock__transport"
          onClick={togglePlay}
          disabled={controlsDisabled}
          aria-pressed={playing}
          aria-label={playing ? "Pause" : "Play"}
        >
          {playing ? (
            <Pause size={18} strokeWidth={2} fill="currentColor" aria-hidden="true" />
          ) : (
            <Play size={18} strokeWidth={2} fill="currentColor" aria-hidden="true" />
          )}
        </button>

        <span className="audio-player-mock__time">{formatDuration(currentTime)}</span>

        <div className="audio-player-mock__scrubber" role="presentation">
          <input
            type="range"
            className="audio-player-mock__range"
            min={0}
            max={duration || meeting.durationSec || 0}
            value={currentTime}
            onChange={handleSeek}
            disabled={controlsDisabled}
            aria-label="Playback position"
          />
        </div>

        <span className="audio-player-mock__time">{formatDuration(duration)}</span>

        <div className="audio-player-mock__tracks" role="group" aria-label="Audio track">
          <button
            type="button"
            className={`audio-player-mock__track-btn${track === "mic" ? " is-active" : ""}`}
            onClick={() => setTrack("mic")}
            aria-pressed={track === "mic"}
          >
            Mic
          </button>
          <button
            type="button"
            className={`audio-player-mock__track-btn${track === "system" ? " is-active" : ""}`}
            onClick={() => setTrack("system")}
            disabled={!hasSystem}
            aria-pressed={track === "system"}
            aria-label={hasSystem ? "System audio" : "System audio (not recorded for this meeting)"}
            title={hasSystem ? undefined : "No system audio"}
          >
            System
          </button>
        </div>
      </div>

      {error && <p className="audio-player-mock__note audio-player-mock__note--error">Couldn&apos;t load audio.</p>}
    </div>
  );
}

/**
 * Static, non-functional control surface shown outside the desktop app
 * (e.g. `yarn dev` in a plain browser), where there's no real audio file
 * for the webview to load.
 */
function AudioPlayerPreview({ meeting }: AudioPlayerProps) {
  const [playing, setPlaying] = useState(false);
  const [track, setTrack] = useState<Track>("mic");

  return (
    <div className="audio-player-mock" aria-label="Audio preview (playback not available in browser)">
      <div className="audio-player-mock__row">
        <button
          type="button"
          className="audio-player-mock__transport"
          onClick={() => setPlaying((p) => !p)}
          aria-pressed={playing}
          aria-label={playing ? "Pause preview" : "Play preview"}
        >
          {playing ? (
            <Pause size={18} strokeWidth={2} fill="currentColor" aria-hidden="true" />
          ) : (
            <Play size={18} strokeWidth={2} fill="currentColor" aria-hidden="true" />
          )}
        </button>

        <span className="audio-player-mock__time">{formatDuration(0)}</span>

        <div className="audio-player-mock__scrubber" role="presentation">
          <input
            type="range"
            className="audio-player-mock__range"
            min={0}
            max={meeting.durationSec}
            value={0}
            disabled
            aria-label="Playback position (unavailable in this preview)"
          />
        </div>

        <span className="audio-player-mock__time">{formatDuration(meeting.durationSec)}</span>

        <div className="audio-player-mock__tracks" role="group" aria-label="Audio track">
          <button
            type="button"
            className={`audio-player-mock__track-btn${track === "mic" ? " is-active" : ""}`}
            onClick={() => setTrack("mic")}
            aria-pressed={track === "mic"}
          >
            Mic
          </button>
          <button
            type="button"
            className={`audio-player-mock__track-btn${track === "system" ? " is-active" : ""}`}
            onClick={() => setTrack("system")}
            aria-pressed={track === "system"}
          >
            System
          </button>
        </div>
      </div>

      <p className="audio-player-mock__note">Preview only — playback isn&apos;t wired up yet.</p>
    </div>
  );
}
