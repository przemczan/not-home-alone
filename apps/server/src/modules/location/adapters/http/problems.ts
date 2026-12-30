import { problemTypes } from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import {
  AddressSearchUnavailable,
  CheckInChatRefused,
  ChildWithoutControl,
  ConnectionsChoiceFromSharedDevice,
  ControlNotAllowed,
  HistoryDeletionNotAllowed,
  InvalidHistoryRange,
  InvalidMapArea,
  InvalidPause,
  InvalidPlaceAlerts,
  InvalidTemporaryShare,
  LocateTooSoon,
  LocationAdminOnly,
  LocationError,
  LocationMemberNotAllowed,
  LocationMemberNotFound,
  LocationOff,
  MapDownloadRunning,
  MapSourceChanged,
  MapSourceUnavailable,
  NoMapFile,
  NoPhoneToReach,
  NotEnoughSpace,
  NotSharedWithYou,
  OwnLocationFromSharedDevice,
  OwnLocationWithoutControl,
  OwnReminderNeedsEdit,
  PlaceDeletionNotAllowed,
  PlaceNotFound,
  PlaceTickNotAllowed,
  ReminderLinkNotAvailable,
  ReminderNotFound,
  ReminderPersonNotAllowed,
  SharedDevice,
  TemporaryShareNotFound,
  TooManyReminders,
} from "../../domain/errors.ts";

/** The reason a `validation-failed` problem gives for a link the caller doesn't see as available. */
export const LINK_NOT_AVAILABLE_REASON = "link-not-available";

/** The problem answered for a location error; any other error is left as it is. */
export function problemOf(error: unknown): unknown {
  if (!(error instanceof LocationError)) return error;
  if (error instanceof LocationMemberNotAllowed) {
    return new HttpProblem(422, problemTypes.locationMemberNotAllowed, {
      detail: error.message,
      reasons: error.memberIds,
    });
  }
  if (error instanceof CheckInChatRefused) {
    // As the route gate answers for chat's own routes, though a 409 here: the check-in's route is
    // on, only the chat it asked to post to isn't (docs/location/api.md › Check-ins).
    return error.refusal === "switched-off"
      ? new HttpProblem(409, problemTypes.moduleSwitchedOff, { detail: error.message })
      : new HttpProblem(403, problemTypes.modulePermissionTooLow, { detail: error.message });
  }
  if (error instanceof ChildWithoutControl) {
    return new HttpProblem(403, problemTypes.childWithoutControl, { detail: error.message });
  }
  if (error instanceof SharedDevice || error instanceof ConnectionsChoiceFromSharedDevice) {
    return new HttpProblem(403, problemTypes.sharedDevice, { detail: error.message });
  }
  if (
    error instanceof ControlNotAllowed ||
    error instanceof HistoryDeletionNotAllowed ||
    error instanceof PlaceTickNotAllowed ||
    error instanceof LocationAdminOnly ||
    error instanceof PlaceDeletionNotAllowed
  ) {
    return new HttpProblem(403, problemTypes.forbidden, { detail: error.message });
  }
  if (error instanceof NotSharedWithYou) {
    return new HttpProblem(403, problemTypes.notSharedWithYou, { detail: error.message });
  }
  if (error instanceof LocateTooSoon) {
    // As the platform's RateLimiter answers: the seconds until the caller may ask again.
    return new HttpProblem(429, problemTypes.rateLimited, {
      detail: error.message,
      headers: { "retry-after": String(error.retryAfterSeconds) },
    });
  }
  if (error instanceof NoPhoneToReach) {
    return new HttpProblem(409, problemTypes.noPhoneToReach, { detail: error.message });
  }
  if (
    error instanceof TemporaryShareNotFound ||
    error instanceof LocationMemberNotFound ||
    error instanceof PlaceNotFound
  ) {
    return new HttpProblem(404, problemTypes.notFound, { detail: error.message });
  }
  if (
    error instanceof InvalidTemporaryShare ||
    error instanceof InvalidPause ||
    error instanceof InvalidHistoryRange ||
    error instanceof InvalidMapArea ||
    error instanceof InvalidPlaceAlerts
  ) {
    return new HttpProblem(400, problemTypes.validationFailed, { reasons: [error.message] });
  }
  return reminderProblemOf(error);
}

/** The problems of a member's own reminders (docs/location/api.md#routes). */
function reminderProblemOf(error: LocationError): unknown {
  if (error instanceof ReminderPersonNotAllowed) {
    return new HttpProblem(422, problemTypes.locationMemberNotAllowed, {
      detail: error.message,
      reasons: [error.memberId],
    });
  }
  if (error instanceof OwnReminderNeedsEdit) {
    return new HttpProblem(403, problemTypes.modulePermissionTooLow, { detail: error.message });
  }
  if (error instanceof OwnLocationFromSharedDevice) {
    return new HttpProblem(403, problemTypes.sharedDevice, { detail: error.message });
  }
  if (error instanceof OwnLocationWithoutControl) {
    return new HttpProblem(403, problemTypes.childWithoutControl, { detail: error.message });
  }
  if (error instanceof LocationOff) {
    return new HttpProblem(409, problemTypes.locationOff, { detail: error.message });
  }
  if (error instanceof ReminderNotFound) {
    return new HttpProblem(404, problemTypes.notFound, { detail: error.message });
  }
  if (error instanceof ReminderLinkNotAvailable) {
    return new HttpProblem(400, problemTypes.validationFailed, {
      detail: error.message,
      reasons: [LINK_NOT_AVAILABLE_REASON],
    });
  }
  if (error instanceof TooManyReminders) {
    return new HttpProblem(409, problemTypes.tooManyReminders, { detail: error.message });
  }
  return mapProblemOf(error);
}

/**
 * The map file's problems (docs/location/api.md#routes). MapCheckFailed is left as it is, a 500:
 * a written file failing its check is the server's fault, and it ends a download in the background
 * (its `failed` state says `check-failed`) rather than answering a request.
 */
function mapProblemOf(error: LocationError): unknown {
  if (error instanceof NoMapFile) {
    return new HttpProblem(404, problemTypes.noMapFile, { detail: error.message });
  }
  if (error instanceof NotEnoughSpace) {
    return new HttpProblem(409, problemTypes.notEnoughSpace, { detail: error.message });
  }
  if (error instanceof MapDownloadRunning) {
    return new HttpProblem(409, problemTypes.mapDownloadRunning, { detail: error.message });
  }
  // The build's server failed us, as a gateway's upstream does.
  if (error instanceof MapSourceUnavailable || error instanceof MapSourceChanged) {
    return new HttpProblem(502, problemTypes.mapSourceUnavailable, { detail: error.message });
  }
  // The hosted map's search failed us, as a gateway's upstream does.
  if (error instanceof AddressSearchUnavailable) {
    return new HttpProblem(502, problemTypes.addressSearchUnavailable, { detail: error.message });
  }
  return error;
}

/** Runs a handler's work, answering a location error with its problem. */
export async function answeringProblems<Result>(
  work: () => Result | Promise<Result>,
): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    throw problemOf(error);
  }
}
