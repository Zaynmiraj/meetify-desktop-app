import type { Meeting, Settings } from "../types";

export const defaultSettings: Settings = {
  transcribeProvider: "openai",
  transcribeModel: "gpt-4o-transcribe",
  summaryProvider: "openai",
  summaryModel: "gpt-4o",
  defaultLanguage: "auto",
  apiKeys: {
    openai: "",
    gemini: "",
    elevenlabs: "",
  },
};

export function seedMeetings(): Meeting[] {
  const englishMeeting: Meeting = {
    id: "seed-1",
    title: "Weekly Team Standup",
    createdAt: Date.UTC(2026, 6, 7, 15, 0, 0),
    durationSec: 1520,
    language: "en",
    status: "done",
    audio: {
      micPath: "/mock/audio/seed-1-mic.wav",
      systemPath: "/mock/audio/seed-1-system.wav",
    },
    transcript: [
      { speaker: "You", start: 0, end: 12, text: "Alright, let's get started. Can everyone give a quick status update?" },
      { speaker: "Participants", start: 13, end: 42, text: "Sure — I finished the onboarding flow redesign and pushed it for review yesterday. Just waiting on QA sign-off before we merge." },
      { speaker: "You", start: 43, end: 58, text: "Nice, that's ahead of schedule. Any blockers on the QA side we should know about?" },
      { speaker: "Participants", start: 59, end: 95, text: "Not really, though the staging environment was flaky this morning. We restarted it and it's stable now, so testing should wrap up by end of day." },
      { speaker: "You", start: 96, end: 118, text: "Good to hear. I spent most of yesterday on the transcription pipeline — got the mic and system audio streams merging correctly, and the diarization is looking pretty accurate." },
      { speaker: "Participants", start: 119, end: 150, text: "That's great progress. Did you also look at latency for longer recordings? We had that concern from last week about anything over thirty minutes." },
      { speaker: "You", start: 151, end: 190, text: "Yes, I ran a sixty-minute test file through it and processing stayed under two minutes end to end, so we should be fine for typical meeting lengths." },
      { speaker: "Participants", start: 191, end: 225, text: "Perfect. One more thing — the design team asked if we could add a export-to-PDF option for meeting summaries. Should we scope that for this sprint or push it?" },
      { speaker: "You", start: 226, end: 260, text: "Let's push it to next sprint. I'd rather we lock down the core recording and summary flow first before adding export formats." },
      { speaker: "Participants", start: 261, end: 290, text: "Agreed, that makes sense. I'll update the backlog and let the design team know it's planned but not this sprint." },
      { speaker: "You", start: 291, end: 320, text: "Sounds good. Let's also plan to do a quick demo of the transcription pipeline at Friday's sync so the rest of the team can see where things stand." },
      { speaker: "Participants", start: 321, end: 345, text: "I'll add it to the agenda. Anything else before we wrap up?" },
      { speaker: "You", start: 346, end: 368, text: "Nope, that covers it. Thanks everyone, talk soon." },
    ],
    summary: {
      text:
        "Standup summary:\n" +
        "- Onboarding flow redesign is complete and in review; QA sign-off expected by end of day after a brief staging hiccup was resolved.\n" +
        "- Transcription pipeline now merges mic and system audio correctly, with accurate diarization; a 60-minute test file processed in under two minutes.\n" +
        "- Export-to-PDF for meeting summaries was requested by design but deliberately deferred to next sprint to keep focus on core recording and summary flow.\n" +
        "- Action item: update backlog to reflect deferred PDF export and notify the design team.\n" +
        "- Action item: prepare a short demo of the transcription pipeline for Friday's sync.",
      transcribeProvider: "openai",
      summaryProvider: "openai",
    },
  };

  const mixedMeeting: Meeting = {
    id: "seed-2",
    title: "Product Review – প্রোডাক্ট রিভিউ",
    createdAt: Date.UTC(2026, 6, 5, 10, 30, 0),
    durationSec: 2705,
    language: "bn-en",
    status: "done",
    audio: {
      micPath: "/mock/audio/seed-2-mic.wav",
      systemPath: "/mock/audio/seed-2-system.wav",
    },
    transcript: [
      { speaker: "You", start: 0, end: 20, text: "আজকের meeting শুরু করা যাক। আমরা নতুন dashboard feature নিয়ে discuss করব।" },
      { speaker: "Participants", start: 21, end: 55, text: "ঠিক আছে। আমি প্রথমে বলি — dashboard এর loading time আগের চেয়ে অনেক improve হয়েছে, এখন প্রায় দুই সেকেন্ডের মধ্যে load হয়ে যায়।" },
      { speaker: "You", start: 56, end: 80, text: "Excellent! সেটা তো বেশ বড় একটা performance win। তুমি কি caching strategy টাও update করেছ?" },
      { speaker: "Participants", start: 81, end: 120, text: "হ্যাঁ, আমরা Redis caching যোগ করেছি এবং stale data এর problem টাও fix হয়ে গেছে। এখন cache invalidation ঠিকমতো কাজ করছে।" },
      { speaker: "You", start: 121, end: 150, text: "খুব ভালো। এবার আসা যাক mobile responsiveness নিয়ে — সেই bug report গুলো কি সব resolve হয়েছে?" },
      { speaker: "Participants", start: 151, end: 190, text: "প্রায় সবগুলো fix হয়ে গেছে, শুধু একটা edge case বাকি আছে যেখানে tablet view তে sidebar overlap করছে। কালকের মধ্যে সেটাও শেষ হয়ে যাবে।" },
      { speaker: "You", start: 191, end: 215, text: "Great, that sounds manageable। পরের sprint এ আমরা কি notification system টা শুরু করতে পারব?" },
      { speaker: "Participants", start: 216, end: 250, text: "হ্যাঁ, definitely। আমি already একটা design draft বানিয়ে রেখেছি, আগামীকাল share করব review এর জন্য।" },
      { speaker: "You", start: 251, end: 275, text: "চমৎকার। তাহলে আজকের জন্য এইটুকুই যথেষ্ট। সবাইকে ধন্যবাদ, thanks for joining." },
    ],
    summary: {
      text:
        "প্রোডাক্ট রিভিউ সারাংশ:\n" +
        "- Dashboard এর loading time অনেক improve হয়েছে, এখন প্রায় দুই সেকেন্ডে load হয়।\n" +
        "- Redis caching যোগ করা হয়েছে এবং stale data এর issue resolve হয়েছে।\n" +
        "- Mobile responsiveness bug গুলোর মধ্যে বেশিরভাগ fixed, শুধু tablet sidebar overlap বাকি — কালকের মধ্যে শেষ হবে।\n" +
        "- Action item: notification system এর design draft আগামীকাল review এর জন্য share করা হবে।",
      transcribeProvider: "gemini",
      summaryProvider: "gemini",
    },
  };

  const processingMeeting: Meeting = {
    id: "seed-3",
    title: "Client Call – Onboarding",
    createdAt: Date.UTC(2026, 6, 9, 9, 0, 0),
    durationSec: 300,
    language: "auto",
    status: "processing",
    audio: {
      micPath: "/mock/audio/seed-3-mic.wav",
      systemPath: "/mock/audio/seed-3-system.wav",
    },
    transcript: [],
    summary: null,
  };

  return [englishMeeting, mixedMeeting, processingMeeting];
}
