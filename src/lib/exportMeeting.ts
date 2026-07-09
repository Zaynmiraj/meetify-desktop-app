import type { Meeting, TranscriptSegment } from "../types";
import { formatDuration } from "./format";

/** e.g. "July 9, 2026" — used in the export header, locale-formatted. */
function formatExportDate(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function segmentLine(seg: TranscriptSegment, bold: boolean): string {
  const speaker = bold ? `**${seg.speaker}**` : seg.speaker;
  return `${speaker} [${formatDuration(seg.start)}] ${seg.text}`;
}

/** Renders a meeting's summary + transcript as Markdown, suitable for pasting elsewhere. */
export function meetingToMarkdown(m: Meeting): string {
  const lines: string[] = [];

  lines.push(`# ${m.title}`);
  lines.push(`${formatExportDate(m.createdAt)} · ${formatDuration(m.durationSec)}`);
  lines.push("");

  lines.push("## Summary");
  lines.push("");
  if (m.summary) {
    lines.push(m.summary.text);
    lines.push("");
    lines.push(`_Generated with ${m.summary.transcribeProvider} / ${m.summary.summaryProvider}_`);
  } else {
    lines.push("_No summary available yet._");
  }
  lines.push("");

  lines.push("## Transcript");
  lines.push("");
  if (m.transcript.length > 0) {
    for (const seg of m.transcript) {
      lines.push(segmentLine(seg, true));
    }
  } else {
    lines.push("_No transcript available yet._");
  }

  return lines.join("\n");
}

/** Renders a meeting's summary + transcript as plain text (no Markdown syntax). */
export function meetingToPlainText(m: Meeting): string {
  const lines: string[] = [];

  lines.push(m.title);
  lines.push(`${formatExportDate(m.createdAt)} · ${formatDuration(m.durationSec)}`);
  lines.push("");

  lines.push("Summary");
  lines.push("-------");
  if (m.summary) {
    lines.push(m.summary.text);
    lines.push("");
    lines.push(`Generated with ${m.summary.transcribeProvider} / ${m.summary.summaryProvider}`);
  } else {
    lines.push("No summary available yet.");
  }
  lines.push("");

  lines.push("Transcript");
  lines.push("----------");
  if (m.transcript.length > 0) {
    for (const seg of m.transcript) {
      lines.push(segmentLine(seg, false));
    }
  } else {
    lines.push("No transcript available yet.");
  }

  return lines.join("\n");
}
