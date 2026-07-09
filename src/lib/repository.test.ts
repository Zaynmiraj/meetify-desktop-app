import { LocalStorageRepository } from "./repository";
import { defaultSettings } from "./mockData";

beforeEach(() => localStorage.clear());

test("saves and lists a meeting", async () => {
  const repo = new LocalStorageRepository();
  const m = { ...(await repo.listMeetings())[0] };
  await repo.saveMeeting({ ...m, id: "x1", title: "Test" } as any);
  const got = await repo.getMeeting("x1");
  expect(got?.title).toBe("Test");
});

test("returns default settings when none saved", async () => {
  const repo = new LocalStorageRepository();
  expect(await repo.getSettings()).toEqual(defaultSettings);
});

test("listMeetings falls back to seeded meetings when stored JSON is corrupt", async () => {
  localStorage.setItem("meetify.meetings", "{bad json");
  const repo = new LocalStorageRepository();
  const meetings = await repo.listMeetings();
  expect(meetings.length).toBeGreaterThan(0);
  expect(meetings.map((m) => m.id)).toEqual(["seed-1", "seed-2", "seed-3"]);
});

test("getSettings falls back to defaultSettings when stored JSON is corrupt", async () => {
  localStorage.setItem("meetify.settings", "{bad json");
  const repo = new LocalStorageRepository();
  expect(await repo.getSettings()).toEqual(defaultSettings);
});
