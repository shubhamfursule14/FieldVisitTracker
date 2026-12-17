/**
 * Returns true if the given ISO timestamp falls on the same local calendar day
 * as `referenceDate` (defaults to now).
 */
export function isSameLocalDay(
  isoDate: string,
  referenceDate: Date = new Date(),
): boolean {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return false;
  }

  return (
    parsed.getFullYear() === referenceDate.getFullYear() &&
    parsed.getMonth() === referenceDate.getMonth() &&
    parsed.getDate() === referenceDate.getDate()
  );
}

/**
 * Formats an ISO timestamp into a concise local date & time string
 * suitable for visit cards (e.g. "Dec 17, 2:15 PM").
 */
export function formatVisitDateTime(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return 'Unknown time';
  }

  try {
    return parsed.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return parsed.toISOString();
  }
}

/**
 * Formats today's header date (e.g. "Thursday, Dec 17").
 */
export function formatTodayHeaderDate(date: Date = new Date()): string {
  try {
    return date.toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return date.toDateString();
  }
}
