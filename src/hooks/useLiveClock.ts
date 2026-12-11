import { useEffect, useState } from 'react';
import { getTodayCalendarDate } from '../lib/statusHelpers';

export interface LiveClockSnapshot {
  todayIso: string;
  nowMs: number;
}

/** Keeps today's calendar date and current timestamp fresh across midnight and status expirations. */
export function useLiveClock(intervalMs = 30_000): LiveClockSnapshot {
  const [clock, setClock] = useState<LiveClockSnapshot>(() => {
    const now = Date.now();
    return {
      todayIso: getTodayCalendarDate(new Date(now)),
      nowMs: now,
    };
  });

  useEffect(() => {
    const refresh = () => {
      const now = Date.now();
      const nextToday = getTodayCalendarDate(new Date(now));
      setClock((prev) => {
        if (prev.todayIso === nextToday && Math.abs(now - prev.nowMs) < intervalMs / 2) {
          return prev;
        }
        return { todayIso: nextToday, nowMs: now };
      });
    };

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refresh();
      }
    }, intervalMs);

    const onWake = () => {
      if (document.visibilityState === 'visible') {
        refresh();
      }
    };

    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
    };
  }, [intervalMs]);

  return clock;
}
