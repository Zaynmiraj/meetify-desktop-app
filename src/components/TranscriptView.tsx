import { MessageSquareText } from "lucide-react";
import { formatDuration } from "../lib/format";
import type { TranscriptSegment } from "../types";

interface TranscriptViewProps {
  segments: TranscriptSegment[];
}

/**
 * A chronological, speaker-separated transcript. "You" segments anchor right
 * with the accent color; "Participants" segments anchor left in a neutral
 * tone — the same left/right split a two-track call recording implies.
 */
export default function TranscriptView({ segments }: TranscriptViewProps) {
  if (segments.length === 0) {
    return (
      <section className="transcript-view transcript-view--empty" aria-label="Transcript">
        <h2 className="transcript-view__heading">Transcript</h2>
        <div className="transcript-view__placeholder">
          <MessageSquareText size={20} strokeWidth={2} aria-hidden="true" />
          <p>No transcript yet.</p>
        </div>
      </section>
    );
  }

  return (
    <section className="transcript-view" aria-label="Transcript">
      <h2 className="transcript-view__heading">Transcript</h2>
      <ol className="transcript-view__list">
        {segments.map((seg, i) => (
          <li
            key={i}
            className={`transcript-view__row transcript-view__row--${
              seg.speaker === "You" ? "you" : "participants"
            }`}
          >
            <div className="transcript-view__bubble">
              <div className="transcript-view__meta">
                <span className="transcript-view__speaker">{seg.speaker}</span>
                <span className="transcript-view__timestamp">{formatDuration(seg.start)}</span>
              </div>
              <p className="transcript-view__text">{seg.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
