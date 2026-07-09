import { act, renderHook } from "@testing-library/react";
import { useRecordingClock } from "./useRecordingClock";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test("useRecordingClock starts at 0 and stays 0 while inactive", () => {
  const { result } = renderHook(() => useRecordingClock(false));
  expect(result.current).toBe(0);

  act(() => {
    vi.advanceTimersByTime(5000);
  });
  expect(result.current).toBe(0);
});

test("useRecordingClock increments once per second while active", () => {
  const { result } = renderHook(() => useRecordingClock(true));
  expect(result.current).toBe(0);

  act(() => {
    vi.advanceTimersByTime(3000);
  });
  expect(result.current).toBe(3);
});

test("useRecordingClock resets to 0 on a false -> true transition", () => {
  const { result, rerender } = renderHook(({ active }) => useRecordingClock(active), {
    initialProps: { active: true },
  });

  act(() => {
    vi.advanceTimersByTime(4000);
  });
  expect(result.current).toBe(4);

  rerender({ active: false });
  act(() => {
    vi.advanceTimersByTime(10000);
  });
  expect(result.current).toBe(4); // no ticking while inactive

  rerender({ active: true });
  expect(result.current).toBe(0); // reset on the false -> true transition

  act(() => {
    vi.advanceTimersByTime(2000);
  });
  expect(result.current).toBe(2);
});

test("useRecordingClock clears its interval on unmount", () => {
  const clearSpy = vi.spyOn(globalThis, "clearInterval");
  const { unmount } = renderHook(() => useRecordingClock(true));

  unmount();

  expect(clearSpy).toHaveBeenCalled();
  clearSpy.mockRestore();
});
