/**
 * Formats dates consistently across the app as 'Mon, 20 Dec 2026' in the user's local timezone.
 */
export function formatDisplayDate(input: Date | string | number | null | undefined): string {
  if (input === null || input === undefined || input === "") return "";
  let date: Date;
  if (input instanceof Date) {
    date = input;
  } else if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
    const [y, m, d] = input.split("-").map(Number);
    date = new Date(y, m - 1, d);
  } else {
    date = new Date(input);
  }
  if (Number.isNaN(date.getTime())) return String(input);
  try {
    const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short" }).format(date);
    const day = new Intl.DateTimeFormat("en-GB", { day: "numeric" }).format(date);
    const month = new Intl.DateTimeFormat("en-GB", { month: "short" }).format(date);
    const year = new Intl.DateTimeFormat("en-GB", { year: "numeric" }).format(date);
    return `${weekday}, ${day} ${month} ${year}`;
  } catch {
    return date.toDateString();
  }
}
