import type { Meeting, MeetingsRepository, Settings } from "../types";
import { defaultSettings } from "./mockData";

const MEETINGS_KEY = "meetify.meetings";
const SETTINGS_KEY = "meetify.settings";
const SCHEMA_KEY = "meetify.schemaVersion";
const SCHEMA_VERSION = "2";

/**
 * Runs once (per stored schema version). Version 2 drops the old meetings list
 * — the seeded demo meetings and the earlier simulated test recordings — so
 * the Library starts clean and only shows real recordings. Settings, including
 * the user's API keys, are deliberately preserved.
 */
function runMigrationsOnce(): void {
  if (localStorage.getItem(SCHEMA_KEY) === SCHEMA_VERSION) return;
  localStorage.removeItem(MEETINGS_KEY);
  localStorage.setItem(SCHEMA_KEY, SCHEMA_VERSION);
}

export class LocalStorageRepository implements MeetingsRepository {
  constructor() {
    runMigrationsOnce();
  }

  async listMeetings(): Promise<Meeting[]> {
    const raw = localStorage.getItem(MEETINGS_KEY);
    if (raw === null) return [];
    try {
      return JSON.parse(raw) as Meeting[];
    } catch {
      // Corrupt data: drop it rather than trap the app on a loading state.
      // No fake seed data — the user's real recordings are the only content.
      localStorage.removeItem(MEETINGS_KEY);
      return [];
    }
  }

  async getMeeting(id: string): Promise<Meeting | null> {
    const meetings = await this.listMeetings();
    return meetings.find((m) => m.id === id) ?? null;
  }

  async saveMeeting(m: Meeting): Promise<void> {
    const meetings = await this.listMeetings();
    const idx = meetings.findIndex((x) => x.id === m.id);
    if (idx >= 0) {
      meetings[idx] = m;
    } else {
      meetings.unshift(m);
    }
    localStorage.setItem(MEETINGS_KEY, JSON.stringify(meetings));
  }

  async deleteMeeting(id: string): Promise<void> {
    const meetings = await this.listMeetings();
    const next = meetings.filter((m) => m.id !== id);
    localStorage.setItem(MEETINGS_KEY, JSON.stringify(next));
  }

  async getSettings(): Promise<Settings> {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw === null) return defaultSettings;
    try {
      return JSON.parse(raw) as Settings;
    } catch {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(defaultSettings));
      return defaultSettings;
    }
  }

  async saveSettings(s: Settings): Promise<void> {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  }
}

export const repository = new LocalStorageRepository();
