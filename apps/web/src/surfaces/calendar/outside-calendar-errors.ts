import { problemTypes, type OutsideCalendarError } from "@nothomealone/contracts";
import type { TFunction } from "i18next";
import { ApiProblem } from "../../api/client.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { formatTime } from "./time.ts";

/** How a failed update is explained: its texts under `outside.errors`, and what mends it. */
interface FailedUpdate {
  readonly key: string;
  /**
   * What mends it: a new link; a new link or an admin's change on the server; or nothing the member
   * does, as the next try may pass.
   */
  readonly mendedBy: "new-link" | "new-link-or-admin" | "waiting";
}

const failedUpdates: Readonly<Record<OutsideCalendarError, FailedUpdate>> = {
  "address-not-allowed": { key: "addressNotAllowed", mendedBy: "new-link-or-admin" },
  unreachable: { key: "unreachable", mendedBy: "waiting" },
  "timed-out": { key: "timedOut", mendedBy: "waiting" },
  "too-many-redirects": { key: "tooManyRedirects", mendedBy: "new-link" },
  "access-denied": { key: "accessDenied", mendedBy: "new-link" },
  "not-found": { key: "notFound", mendedBy: "new-link" },
  "unexpected-answer": { key: "unexpectedAnswer", mendedBy: "waiting" },
  "file-too-large": { key: "fileTooLarge", mendedBy: "new-link" },
  "not-a-calendar": { key: "notACalendar", mendedBy: "new-link" },
  "too-many-events": { key: "tooManyEvents", mendedBy: "new-link" },
  "too-many-occurrences": { key: "tooManyOccurrences", mendedBy: "new-link" },
  "reading-timed-out": { key: "readingTimedOut", mendedBy: "waiting" },
  "reading-failed": { key: "readingFailed", mendedBy: "waiting" },
  "link-unreadable": { key: "linkUnreadable", mendedBy: "new-link" },
};

/** A code this page doesn't know, such as a newer server's, gets the general text. */
export function failedUpdateOf(error: string): FailedUpdate {
  const known: Readonly<Record<string, FailedUpdate | undefined>> = failedUpdates;
  return known[error] ?? { key: "unknown", mendedBy: "waiting" };
}

const MINUTE_MS = 60_000;

/** What the server's refusal of something done to an outside calendar means, in the member's words. */
export function refusalText(error: unknown, { t, language, timeZone }: RefusalWords): string {
  switch (problemTypeOf(error)) {
    case problemTypes.outsideCalendarLinkNotAllowed:
      return t("outside.refused.link");
    case problemTypes.tooManyOutsideCalendars:
      return t("outside.refused.tooMany");
    case problemTypes.forbidden:
      return t("outside.refused.forbidden");
    case problemTypes.notFound:
      return t("outside.notices.gone");
    case problemTypes.rateLimited: {
      const retryAt = error instanceof ApiProblem ? error.retryAt : undefined;
      if (retryAt === undefined) return t("outside.refused.tooOftenNoTime");
      // Rounded up to the next minute, so the time shown is never too early.
      const minute = new Date(Math.ceil(retryAt / MINUTE_MS) * MINUTE_MS).toISOString();
      return t("outside.refused.tooOften", { time: formatTime(minute, timeZone, language) });
    }
    default:
      return t(commonErrorKey(error), { ns: "common" });
  }
}

/** What a refusal is worded with: the texts, and the language and zone of a time in them. */
export interface RefusalWords {
  readonly t: TFunction<"calendar">;
  readonly language: string;
  readonly timeZone: string;
}
