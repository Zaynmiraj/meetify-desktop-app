import { formatDuration, formatRelativeDate } from "./format";

test("formatDuration formats mm:ss and h:mm:ss", () => {
  expect(formatDuration(32)).toBe("0:32");
  expect(formatDuration(452)).toBe("7:32");
  expect(formatDuration(3850)).toBe("1:04:10");
});

test("formatRelativeDate handles recent times", () => {
  const now = 1_000_000_000_000;
  expect(formatRelativeDate(now - 30_000, now)).toBe("Just now");
  expect(formatRelativeDate(now - 3 * 3600_000, now)).toBe("3h ago");
});
