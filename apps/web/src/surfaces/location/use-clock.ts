import { useEffect, useState } from "react";

/** Often enough that "3 min ago" and today's day move on while the page stays open. */
const TICK_MS = 30_000;

/** The time now, moving on every 30 seconds, for "… ago", stale markers and today's day. */
export function useClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, TICK_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, []);
  return now;
}
