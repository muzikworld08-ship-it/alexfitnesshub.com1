import { formatLocalDate, resolveUserTimeZone } from "./timezone";

/**
 * Formats dates consistently across the app as 'Mon, 20 Dec ...' in the user's local timezone.
 */
export function formatDisplayDate(
  input: Date | string | number | null | undefined,
  timeZone?: string | null
): string {
  return formatLocalDate(input, resolveUserTimeZone(timeZone), {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
