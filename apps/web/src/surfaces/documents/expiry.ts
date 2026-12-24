/**
 * Where a document stands on `today` (docs/documents/spec.md, Expiring soon and expired): `soon`
 * from a month before its date to the date itself, `expired` for a month after it, then
 * `long-expired`. Days are `YYYY-MM-DD`, which compare as text.
 */
export type ExpiryState = "none" | "later" | "soon" | "expired" | "long-expired";

export function expiryStateOf(expiresOn: string | null, today: string): ExpiryState {
  if (expiresOn === null) return "none";
  if (expiresOn < today) return monthsFrom(expiresOn, 1) < today ? "long-expired" : "expired";
  return monthsFrom(expiresOn, -1) <= today ? "soon" : "later";
}

/** The list's groups, in its order. */
export const expiryGroups = ["soon", "later", "none", "long-expired"] as const;
export type ExpiryGroup = (typeof expiryGroups)[number];

/**
 * The documents in their groups, each keeping the order the server listed them in; one expired
 * within the last month is with those that expire soon. A group with no document is left out.
 */
export function groupByExpiry<T extends { readonly expiresOn: string | null }>(
  documents: readonly T[],
  today: string,
): readonly { readonly group: ExpiryGroup; readonly documents: readonly T[] }[] {
  const groupOf = ({ expiresOn }: T): ExpiryGroup => {
    const state = expiryStateOf(expiresOn, today);
    return state === "expired" ? "soon" : state;
  };
  return expiryGroups
    .map((group) => ({
      group,
      documents: documents.filter((document) => groupOf(document) === group),
    }))
    .filter((entry) => entry.documents.length > 0);
}

const DAY_MS = 86_400_000;

/** How many days from `today` to the day; negative for one past. */
export function daysUntil(day: string, today: string): number {
  return Math.round((Date.parse(day) - Date.parse(today)) / DAY_MS);
}

/**
 * The same day some months later, or earlier when negative; that month's last day when it has no
 * such day, so a month before 31 March is 28 February, as the server counts it.
 */
export function monthsFrom(day: string, months: number): string {
  const [year = 0, month = 1, dayOfMonth = 1] = day.split("-").map(Number);
  const target = new Date(0);
  target.setUTCFullYear(year, month - 1 + months, 1);
  const lastDay = new Date(target);
  lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
  target.setUTCDate(Math.min(dayOfMonth, lastDay.getUTCDate()));
  return target.toISOString().slice(0, 10);
}
