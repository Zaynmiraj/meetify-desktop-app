import type { MeetingStatus } from "../types";

interface StatusBadgeProps {
  status: MeetingStatus;
}

const STATUS_LABEL: Record<MeetingStatus, string> = {
  recording: "Recording",
  processing: "Processing",
  done: "Done",
  error: "Error",
};

// A gently pulsing dot signals "this is still moving" — recording is live,
// processing is in flight. Done and error are settled states, no motion.
const STATUS_ANIMATED: Record<MeetingStatus, boolean> = {
  recording: true,
  processing: true,
  done: false,
  error: false,
};

/** A small colored pill communicating a meeting's lifecycle state. */
export default function StatusBadge({ status }: StatusBadgeProps) {
  return (
    <span className={`status-badge status-badge--${status}`}>
      <span
        className={`status-badge__dot${STATUS_ANIMATED[status] ? " is-animated" : ""}`}
        aria-hidden="true"
      />
      {STATUS_LABEL[status]}
    </span>
  );
}
