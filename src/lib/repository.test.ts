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
