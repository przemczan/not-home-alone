import { useEffect, useState } from "react";
import { wallClockTimeIn } from "./occurrence-view.ts";

const MINUTE_MS = 60_000;

/**
 * The wall clock in `timeZone` now, `YYYY-MM-DDTHH:mm`, moving every minute, for today's mark, the
 * now line and the birthdays from today.
 */
export function useNow(timeZone: string): string {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, MINUTE_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, []);
  return wallClockTimeIn(now, timeZone);
}
