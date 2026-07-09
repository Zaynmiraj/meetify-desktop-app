import { getTheme, setTheme } from "./theme";

beforeEach(() => localStorage.clear());

test("setTheme persists and reflects on <html>", () => {
  setTheme("dark");
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(getTheme()).toBe("dark");
});

test("getTheme falls back to a valid theme when unset", () => {
  expect(["light", "dark"]).toContain(getTheme());
});
