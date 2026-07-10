import { LocalStorageRepository } from "./repository";
import { defaultSettings } from "./mockData";

beforeEach(() => localStorage.clear());

test("saves and lists a meeting", async () => {
  const repo = new LocalStorageRepository();
  await repo.saveMeeting({ id: "x1", title: "Test" } as any);
  const got = await repo.getMeeting("x1");
  expect(got?.title).toBe("Test");
});

test("a fresh install starts with an empty library (no seed data)", async () => {
  const repo = new LocalStorageRepository();
  expect(await repo.listMeetings()).toEqual([]);
});

test("returns default settings when none saved", async () => {
  const repo = new LocalStorageRepository();
  expect(await repo.getSettings()).toEqual(defaultSettings);
});

test("first load wipes pre-existing meetings once but preserves settings", async () => {
  // Simulate an install from before the version-2 wipe: old meetings present,
  // and the user's settings (with an API key) already saved.
  localStorage.setItem("meetify.meetings", JSON.stringify([{ id: "old-seed" }]));
  const saved: any = { ...defaultSettings, apiKeys: { ...defaultSettings.apiKeys, openai: "sk-user" } };
  localStorage.setItem("meetify.settings", JSON.stringify(saved));

  const repo = new LocalStorageRepository();

  expect(await repo.listMeetings()).toEqual([]); // old meetings wiped
  expect((await repo.getSettings()).apiKeys.openai).toBe("sk-user"); // settings kept
});

test("listMeetings returns [] (not seed data) when stored JSON is corrupt", async () => {
  // Set the current schema version so the migration doesn't wipe first — we
  // want to exercise the corrupt-parse fallback specifically.
  localStorage.setItem("meetify.schemaVersion", "2");
  localStorage.setItem("meetify.meetings", "{bad json");
  const repo = new LocalStorageRepository();
  expect(await repo.listMeetings()).toEqual([]);
});

test("getSettings falls back to defaultSettings when stored JSON is corrupt", async () => {
  localStorage.setItem("meetify.settings", "{bad json");
  const repo = new LocalStorageRepository();
  expect(await repo.getSettings()).toEqual(defaultSettings);
});
