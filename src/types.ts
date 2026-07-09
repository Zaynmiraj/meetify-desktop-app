export type Language = "en" | "bn" | "bn-en" | "auto";
export type Provider = "openai" | "gemini" | "elevenlabs";
export type MeetingStatus = "recording" | "processing" | "done" | "error";
export type Speaker = "You" | "Participants";

export interface TranscriptSegment {
  speaker: Speaker;
  start: number;
  end: number;
  text: string;
}

export interface Meeting {
  id: string;
  title: string;
  createdAt: number; // epoch ms
  durationSec: number;
  language: Language;
  status: MeetingStatus;
  audio: { micPath: string; systemPath: string };
  transcript: TranscriptSegment[];
  summary: { text: string; transcribeProvider: Provider; summaryProvider: Exclude<Provider, "elevenlabs"> } | null;
  error?: string;
}

export interface Settings {
  transcribeProvider: Provider;
  transcribeModel: string;
  summaryProvider: Exclude<Provider, "elevenlabs">;
  summaryModel: string;
  defaultLanguage: Language;
  apiKeys: Record<Provider, string>; // masked in UI; Phase 1 stores in localStorage, later phase → keychain
}

export interface MeetingsRepository {
  listMeetings(): Promise<Meeting[]>;
  getMeeting(id: string): Promise<Meeting | null>;
  saveMeeting(m: Meeting): Promise<void>;
  deleteMeeting(id: string): Promise<void>;
  getSettings(): Promise<Settings>;
  saveSettings(s: Settings): Promise<void>;
}
