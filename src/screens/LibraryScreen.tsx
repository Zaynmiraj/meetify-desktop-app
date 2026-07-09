import { useNavigate } from "react-router-dom";
import { Mic } from "lucide-react";
import { useStore } from "../store";
import MeetingCard from "../components/MeetingCard";
import EmptyState from "../components/EmptyState";
import "./LibraryScreen.css";

export default function LibraryScreen() {
  const meetings = useStore((s) => s.meetings);
  const loaded = useStore((s) => s.loaded);
  const navigate = useNavigate();

  const sorted = [...meetings].sort((a, b) => b.createdAt - a.createdAt);

  return (
    <div className="library-screen">
      <header className="library-screen__header">
        <h1>Meetings</h1>
        {loaded && meetings.length > 0 && (
          <span className="library-screen__count">
            {meetings.length} {meetings.length === 1 ? "meeting" : "meetings"}
          </span>
        )}
      </header>

      {!loaded ? (
        <div className="library-screen__loading" role="status" aria-live="polite">
          <span className="library-screen__spinner" aria-hidden="true" />
          <span>Loading meetings…</span>
        </div>
      ) : sorted.length === 0 ? (
        <EmptyState
          icon={Mic}
          title="No meetings yet"
          hint="Start your first recording"
          action={{ label: "Start recording", onClick: () => navigate("/") }}
        />
      ) : (
        <div className="library-screen__list">
          {sorted.map((meeting, i) => (
            <MeetingCard
              key={meeting.id}
              meeting={meeting}
              // Stagger the enter animation for the first screenful of cards;
              // cap it so a long library doesn't feel sluggish to appear.
              style={{ animationDelay: `${Math.min(i, 8) * 35}ms` }}
              onOpen={(id) => navigate("/library/" + id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
