import type { CSSProperties } from "react";
import { Clock3 } from "lucide-react";
import { formatDuration, formatRelativeDate } from "../lib/format";
import type { Language, Meeting } from "../types";
import StatusBadge from "./StatusBadge";

interface MeetingCardProps {
  meeting: Meeting;
  onOpen: (id: string) => void;
  style?: CSSProperties;
}

const LANGUAGE_LABEL: Record<Language, string> = {
  en: "English",
  bn: "Bangla",
  "bn-en": "Bangla + English",
  auto: "Auto-detect",
};

/** A single past-meeting summary card. The whole card is one clickable/focusable control. */
export default function MeetingCard({ meeting, onOpen, style }: MeetingCardProps) {
  // Real time read, taken during render of this component — not module scope.
  const now = Date.now();

  return (
    <button
      type="button"
      className="meeting-card"
      style={style}
      onClick={() => onOpen(meeting.id)}
    >
      <div className="meeting-card__top">
        <h3 className="meeting-card__title">{meeting.title}</h3>
        <StatusBadge status={meeting.status} />
      </div>

      <div className="meeting-card__meta">
        <span className="meeting-card__meta-item">{formatRelativeDate(meeting.createdAt, now)}</span>
        <span className="meeting-card__sep" aria-hidden="true">
          ·
        </span>
        <span className="meeting-card__meta-item">
          <Clock3 className="meeting-card__meta-icon" size={13} strokeWidth={2} aria-hidden="true" />
          {formatDuration(meeting.durationSec)}
        </span>
      </div>

      <span className="meeting-card__lang-chip">{LANGUAGE_LABEL[meeting.language]}</span>
    </button>
  );
}
