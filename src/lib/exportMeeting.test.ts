import { meetingToMarkdown, meetingToPlainText } from "./exportMeeting";
import type { Meeting } from "../types";

function buildMeeting(overrides: Partial<Meeting> = {}): Meeting {
  return {
    id: "m1",
    title: "Weekly Sync",
    createdAt: Date.UTC(2026, 6, 9, 9, 0, 0),
    durationSec: 125,
    language: "en",
    status: "done",
    audio: { micPath: "/mock/audio/m1-mic.wav", systemPath: "/mock/audio/m1-system.wav" },
    transcript: [
      { speaker: "You", start: 0, end: 5, text: "Let's get started." },
      { speaker: "Participants", start: 6, end: 12, text: "Sounds good." },
    ],
    summary: {
      text: "- Kickoff went well.\n- Next steps assigned.",
      transcribeProvider: "openai",
      summaryProvider: "openai",
    },
    ...overrides,
  };
}

test("meetingToMarkdown includes title, sections, and speaker/timestamp lines", () => {
  const meeting = buildMeeting();
  const md = meetingToMarkdown(meeting);

  expect(md).toContain("Weekly Sync");
  expect(md).toContain("## Summary");
  expect(md).toContain("## Transcript");
  expect(md).toContain("**You** [0:00] Let's get started.");
  expect(md).toContain("**Participants** [0:06] Sounds good.");
});

test("meetingToPlainText includes title, summary, and transcript without markdown syntax", () => {
  const meeting = buildMeeting();
  const text = meetingToPlainText(meeting);

  expect(text).toContain("Weekly Sync");
  expect(text).toContain("Summary");
  expect(text).toContain("Transcript");
  expect(text).toContain("You [0:00] Let's get started.");
  expect(text).toContain("Participants [0:06] Sounds good.");
  expect(text).not.toContain("**");
  expect(text).not.toContain("##");
});

test("meetingToMarkdown handles a null summary gracefully", () => {
  const meeting = buildMeeting({ summary: null, transcript: [] });
  const md = meetingToMarkdown(meeting);

  expect(md).toContain("## Summary");
  expect(md).toContain("## Transcript");
  expect(md.toLowerCase()).toContain("no summary");
});
