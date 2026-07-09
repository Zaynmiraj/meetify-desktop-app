import { useState } from "react";
import { Pause, Play } from "lucide-react";
import { formatDuration } from "../lib/format";
import type { Meeting } from "../types";

interface AudioPlayerMockProps {
  meeting: Meeting;
}

type Track = "mic" | "system";

/**
 * A static transport UI — play/pause, scrubber, mic/system toggle. Nothing
 * here actually plays audio; it's a Phase 1 preview of the control surface
 * real playback will slot into later. Clearly labeled as such.
 */
export default function AudioPlayerMock({ meeting }: AudioPlayerMockProps) {
  const [playing, setPlaying] = useState(false);
  const [track, setTrack] = useState<Track>("mic");

  return (
    <div className="audio-player-mock" aria-label="Audio preview (playback not yet available)">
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

      <p className="audio-player-mock__note">Preview only — playback isn't wired up yet.</p>
    </div>
  );
}
