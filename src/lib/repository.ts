import type { Meeting, MeetingsRepository, Settings } from "../types";
import { defaultSettings, seedMeetings } from "./mockData";

const MEETINGS_KEY = "meetify.meetings";
const SETTINGS_KEY = "meetify.settings";

export class LocalStorageRepository implements MeetingsRepository {
  async listMeetings(): Promise<Meeting[]> {
    const raw = localStorage.getItem(MEETINGS_KEY);
    if (raw === null) {
      const seeded = seedMeetings();
      localStorage.setItem(MEETINGS_KEY, JSON.stringify(seeded));
      return seeded;
    }
    try {
      return JSON.parse(raw) as Meeting[];
    } catch {
      const seeded = seedMeetings();
      localStorage.setItem(MEETINGS_KEY, JSON.stringify(seeded));
      return seeded;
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
