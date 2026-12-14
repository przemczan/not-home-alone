/**
 * How long the server remembers an offline change it applied, so a repeat of it applies nothing; a
 * device never sends a change older (docs/live-updates/spec.md, Offline shopping list). The
 * contracts hold the same number for the API's description.
 */
export const APPLIED_CHANGE_RETENTION_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The oldest a change applied may be at `now` and still be remembered. */
export function appliedChangeCutoff(now: Date): Date {
  return new Date(now.getTime() - APPLIED_CHANGE_RETENTION_DAYS * DAY_MS);
}
