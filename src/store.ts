import { create } from "zustand";
import type { Meeting, Settings } from "./types";
import { repository } from "./lib/repository";
import { defaultSettings } from "./lib/mockData";

interface State {
  meetings: Meeting[];
  settings: Settings | null;
  loaded: boolean;
  load: () => Promise<void>;
  upsertMeeting: (m: Meeting) => Promise<void>;
  removeMeeting: (id: string) => Promise<void>;
  updateSettings: (s: Settings) => Promise<void>;
}

export const useStore = create<State>((set, get) => ({
  meetings: [],
  settings: null,
  loaded: false,
  load: async () => {
    try {
      const [meetings, settings] = await Promise.all([
        repository.listMeetings(),
        repository.getSettings(),
      ]);
      set({ meetings, settings, loaded: true });
    } catch {
      set({ meetings: [], settings: defaultSettings, loaded: true });
    }
  },
  upsertMeeting: async (m) => {
    await repository.saveMeeting(m);
    set({ meetings: [m, ...get().meetings.filter((x) => x.id !== m.id)] });
  },
  removeMeeting: async (id) => {
    await repository.deleteMeeting(id);
    set({ meetings: get().meetings.filter((x) => x.id !== id) });
  },
  updateSettings: async (s) => {
    await repository.saveSettings(s);
    set({ settings: s });
  },
}));
