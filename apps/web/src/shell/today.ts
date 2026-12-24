import { useEffect, useState } from "react";

/** Today in a time zone, `YYYY-MM-DD`; the device's zone when undefined. */
export function todayIn(timeZone: string | undefined, now: Date = new Date()): string {
  // en-CA writes a date as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    ...(timeZone === undefined ? {} : { timeZone }),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

const MINUTE_MS = 60_000;

/** `todayIn`, read again every minute, so a screen left open moves on at that zone's midnight. */
export function useTodayIn(timeZone: string | undefined): string {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, MINUTE_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, []);
  return todayIn(timeZone, now);
}
