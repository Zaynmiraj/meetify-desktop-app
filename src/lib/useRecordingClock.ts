import { useEffect, useRef, useState } from "react";

/**
 * Tracks elapsed whole seconds while `active` is true.
 * - Starts (and stays) at 0 while inactive.
 * - Increments by 1 every second while active.
 * - Resets to 0 on a false -> true transition (a fresh recording).
 * - Its interval is always cleared on unmount or when it goes inactive.
 */
export function useRecordingClock(active: boolean): number {
  const [elapsed, setElapsed] = useState(0);
  const wasActive = useRef(false);

  useEffect(() => {
    if (active && !wasActive.current) {
      setElapsed(0);
    }
    wasActive.current = active;
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => {
      setElapsed((e) => e + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [active]);

  return elapsed;
}
