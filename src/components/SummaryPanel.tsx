import { FileText, Loader2 } from "lucide-react";
import { providerLabel } from "../lib/providerCatalog";
import type { Meeting } from "../types";

interface SummaryPanelProps {
  summary: Meeting["summary"];
}

/** Renders a meeting's AI summary, or a graceful empty/processing state when there isn't one yet. */
export default function SummaryPanel({ summary }: SummaryPanelProps) {
  if (!summary) {
    return (
      <section className="summary-panel summary-panel--empty" aria-label="Summary">
        <h2 className="summary-panel__heading">Summary</h2>
        <div className="summary-panel__placeholder">
          <Loader2 className="summary-panel__placeholder-icon" size={20} strokeWidth={2} aria-hidden="true" />
          <p>No summary yet — it will appear here once processing finishes.</p>
        </div>
      </section>
    );
  }

  return (
    <section className="summary-panel" aria-label="Summary">
      <h2 className="summary-panel__heading">
        <FileText size={16} strokeWidth={2} aria-hidden="true" />
        Summary
      </h2>
      <div className="summary-panel__body">{summary.text}</div>
      <p className="summary-panel__footnote">
        Generated with {providerLabel(summary.transcribeProvider)} / {providerLabel(summary.summaryProvider)}
      </p>
    </section>
  );
}
