import { useEffect, useState } from "react";
import {
  getLocalDateKey,
  resolveUserTimeZone,
  subscribeLocalMidnightRollover,
} from "../utils/timezone";

export * from "../utils/timezone";
export { formatDisplayDate } from "../utils/dateFormat";

/**
 * Reactive hook returning the user's current local YYYY-MM-DD dateKey.
 * Automatically updates on local midnight rollover, app reopen/focus, or timezone changes.
 */
export function useLocalDateKey(preferredTimeZone?: string | null): string {
  const [dateKey, setDateKey] = useState<string>(() =>
    getLocalDateKey(Date.now(), resolveUserTimeZone(preferredTimeZone))
  );

  useEffect(() => {
    const syncNow = () => {
      setDateKey(getLocalDateKey(Date.now(), resolveUserTimeZone(preferredTimeZone)));
    };
    syncNow();
    return subscribeLocalMidnightRollover(
      () => resolveUserTimeZone(preferredTimeZone),
      (detail) => {
        setDateKey(detail.currentDateKey);
      }
    );
  }, [preferredTimeZone]);

  return dateKey;
}
