import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  Clock3,
  Copy,
  FolderOpen,
  Loader2,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useStore } from "../store";
import { formatDuration } from "../lib/format";
import { meetingToMarkdown, meetingToPlainText } from "../lib/exportMeeting";
import { processMeeting } from "../lib/processing";
import { languageLabel } from "../lib/providerCatalog";
import StatusBadge from "../components/StatusBadge";
import EmptyState from "../components/EmptyState";
import AudioPlayer from "../components/AudioPlayer";
import SummaryPanel from "../components/SummaryPanel";
import TranscriptView from "../components/TranscriptView";
import { useToast } from "../components/Toast";
import "./MeetingDetailScreen.css";

export default function MeetingDetailScreen() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const meetings = useStore((s) => s.meetings);
  const loaded = useStore((s) => s.loaded);
  const removeMeeting = useStore((s) => s.removeMeeting);
  const settings = useStore((s) => s.settings);
  const upsertMeeting = useStore((s) => s.upsertMeeting);
  const toast = useToast();

  const [exportOpen, setExportOpen] = useState(false);
  const [copied, setCopied] = useState<"markdown" | "text" | null>(null);
  const [processingBusy, setProcessingBusy] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const exportBtnRef = useRef<HTMLButtonElement>(null);
  const firstMenuItemRef = useRef<HTMLButtonElement>(null);

  const meeting = meetings.find((m) => m.id === id);

  useEffect(() => {
    if (!exportOpen) return;
    function onPointerDown(e: PointerEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setExportOpen(false);
        exportBtnRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    // Move focus into the menu so keyboard users land somewhere useful
    // instead of having to Tab from the trigger through to the first item.
    firstMenuItemRef.current?.focus();
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [exportOpen]);

  useEffect(() => {
    if (copied === null) return;
    const t = setTimeout(() => setCopied(null), 1800);
    return () => clearTimeout(t);
  }, [copied]);

  if (!loaded) {
    return (
      <div className="meeting-detail-screen__loading" role="status" aria-live="polite">
        <Loader2 className="meeting-detail-screen__loading-icon" size={18} strokeWidth={2} aria-hidden="true" />
        <span>Loading meeting…</span>
      </div>
    );
  }

  if (!meeting) {
    return (
      <EmptyState
        icon={FolderOpen}
        title="Meeting not found"
        hint="It may have been deleted, or the link is out of date."
        action={{ label: "Back to library", onClick: () => navigate("/library") }}
      />
    );
  }

  async function handleCopy(kind: "markdown" | "text") {
    if (!meeting) return;
    const content = kind === "markdown" ? meetingToMarkdown(meeting) : meetingToPlainText(meeting);
    await navigator.clipboard.writeText(content);
    setCopied(kind);
    setExportOpen(false);
    exportBtnRef.current?.focus();
    toast.show(`Copied ${kind === "markdown" ? "Markdown" : "plain text"} to clipboard`);
  }

  function handleDelete() {
    if (!meeting) return;
    // NB: no window.confirm() — it silently returns false in the Tauri
    // webview, which is why Delete appeared to do nothing. We confirm inline
    // via `confirmingDelete` state instead.
    const title = meeting.title;
    setConfirmingDelete(false);
    void removeMeeting(meeting.id).then(() => {
      navigate("/library");
      toast.show(`Deleted "${title}"`);
    });
  }

  async function handleProcess() {
    if (!meeting || !settings || processingBusy) return;
    setProcessingBusy(true);
    try {
      await processMeeting(meeting, settings, upsertMeeting);
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Couldn't process this recording.", "error");
    } finally {
      setProcessingBusy(false);
    }
  }

  const createdDate = new Date(meeting.createdAt).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return (
    <div className="meeting-detail-screen">
      <button type="button" className="meeting-detail-screen__back" onClick={() => navigate("/library")}>
        <ArrowLeft size={15} strokeWidth={2} aria-hidden="true" />
        Library
      </button>

      <header className="meeting-detail-screen__header">
        <div className="meeting-detail-screen__heading">
          <h1 className="meeting-detail-screen__title">{meeting.title}</h1>
          <StatusBadge status={meeting.status} />
        </div>

        <div className="meeting-detail-screen__meta">
          <span>{createdDate}</span>
          <span className="meeting-detail-screen__sep" aria-hidden="true">
            ·
          </span>
          <span className="meeting-detail-screen__meta-item">
            <Clock3 size={13} strokeWidth={2} aria-hidden="true" />
            {formatDuration(meeting.durationSec)}
          </span>
          <span className="meeting-detail-screen__sep" aria-hidden="true">
            ·
          </span>
          <span className="meeting-detail-screen__lang-chip">{languageLabel(meeting.language)}</span>
        </div>

        <div className="meeting-detail-screen__actions">
          <div className="meeting-detail-screen__export" ref={menuRef}>
            <button
              type="button"
              ref={exportBtnRef}
              className="meeting-detail-screen__action-btn"
              onClick={() => setExportOpen((o) => !o)}
              aria-haspopup="menu"
              aria-expanded={exportOpen}
            >
              {copied ? <Check size={14} strokeWidth={2} aria-hidden="true" /> : <Copy size={14} strokeWidth={2} aria-hidden="true" />}
              {copied ? "Copied" : "Export"}
              <ChevronDown size={13} strokeWidth={2} aria-hidden="true" />
            </button>

            {exportOpen && (
              <div className="meeting-detail-screen__export-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  ref={firstMenuItemRef}
                  onClick={() => void handleCopy("markdown")}
                >
                  Copy markdown
                </button>
                <button type="button" role="menuitem" onClick={() => void handleCopy("text")}>
                  Copy plain text
                </button>
              </div>
            )}
          </div>

          {confirmingDelete ? (
            <div className="meeting-detail-screen__confirm-delete">
              <button
                type="button"
                className="meeting-detail-screen__action-btn meeting-detail-screen__action-btn--danger"
                onClick={handleDelete}
              >
                <Trash2 size={14} strokeWidth={2} aria-hidden="true" />
                Confirm delete
              </button>
              <button
                type="button"
                className="meeting-detail-screen__action-btn"
                onClick={() => setConfirmingDelete(false)}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="meeting-detail-screen__action-btn meeting-detail-screen__action-btn--danger"
              onClick={() => setConfirmingDelete(true)}
            >
              <Trash2 size={14} strokeWidth={2} aria-hidden="true" />
              Delete
            </button>
          )}
        </div>
      </header>

      <AudioPlayer meeting={meeting} />

      {meeting.status === "processing" ? (
        <div className="meeting-detail-screen__processing">
          <Loader2 className="meeting-detail-screen__processing-icon" size={22} strokeWidth={2} aria-hidden="true" />
          <div>
            <p className="meeting-detail-screen__processing-title">Still processing</p>
            <p className="meeting-detail-screen__processing-hint">
              The transcript and summary will appear here once this recording finishes processing.
            </p>
            <button
              type="button"
              className="meeting-detail-screen__retry-btn"
              onClick={() => void handleProcess()}
              disabled={processingBusy || !settings}
            >
              <RotateCcw size={13} strokeWidth={2} aria-hidden="true" />
              {processingBusy ? "Transcribing…" : "Transcribe & summarize now"}
            </button>
          </div>
        </div>
      ) : meeting.status === "error" ? (
        <div className="meeting-detail-screen__error" role="alert">
          <AlertTriangle className="meeting-detail-screen__error-icon" size={22} strokeWidth={2} aria-hidden="true" />
          <div className="meeting-detail-screen__error-body">
            <p className="meeting-detail-screen__error-title">Processing failed</p>
            <p className="meeting-detail-screen__error-hint">
              {meeting.error ?? "Something went wrong while processing this recording."}
            </p>
            <button
              type="button"
              className="meeting-detail-screen__retry-btn"
              onClick={() => void handleProcess()}
              disabled={processingBusy || !settings}
            >
              <RotateCcw size={13} strokeWidth={2} aria-hidden="true" />
              {processingBusy ? "Retrying…" : "Retry"}
            </button>
          </div>
        </div>
      ) : (
        <div className="meeting-detail-screen__body">
          <SummaryPanel summary={meeting.summary} />
          <TranscriptView segments={meeting.transcript} />
        </div>
      )}
    </div>
  );
}
