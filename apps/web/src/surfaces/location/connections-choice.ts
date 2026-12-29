import {
  problemTypes,
  type ConnectionsChoice,
  type ConnectionsUnknownReason,
} from "@nothomealone/contracts";
import type { TFunction } from "i18next";
import { problemTypeOf } from "../../shell/errors.ts";

/** Whether the member allowed it only for what they share, before it could cover more. */
export function isEarlierYes(choice: ConnectionsChoice): boolean {
  return choice.mayKnow && !choice.withoutSharing && choice.decidedBy === "member";
}

/** Whether connections are told where the member is now, so a phone of theirs already sends. */
export function isToldFromPhone(choice: ConnectionsChoice): boolean {
  return choice.mayKnow && choice.unknownBecause === null;
}

/** Whether a phone is to send for connections while the member doesn't share. */
function isAskedOfPhone(choice: ConnectionsChoice): boolean {
  return (
    choice.mayKnow &&
    choice.withoutSharing &&
    choice.places.length > 0 &&
    choice.connections.length > 0
  );
}

/** The reasons with which no phone of the member's sends for connections. */
const noPhoneSends: ReadonlySet<ConnectionsUnknownReason> = new Set([
  "no-place-ticked",
  "view-only",
  "not-sharing",
  "no-app",
  "app-too-old",
  "waiting-for-phone",
]);

/** What a member's phone does for connections while they don't share. */
export type SendsForConnections = "sends" | "sends-nothing" | "not-known";

/**
 * What a member's phone does for connections while they don't share; `not-known` while the choice
 * isn't loaded, or when nothing came from a phone that should send.
 */
export function sendsForConnections(choice: ConnectionsChoice | undefined): SendsForConnections {
  if (choice === undefined) return "not-known";
  const { unknownBecause } = choice;
  if (!isAskedOfPhone(choice)) return "sends-nothing";
  if (unknownBecause === null) return "sends";
  return noPhoneSends.has(unknownBecause) ? "sends-nothing" : "not-known";
}

/** Whether connections may go on learning of the member's places when they stop sharing. */
export function mayKnowWithoutSharing(choice: ConnectionsChoice | undefined): boolean {
  return choice !== undefined && isAskedOfPhone(choice);
}

/** The words for a choice that couldn't be saved, by whether it was on. */
export function connectionsErrorText(
  error: unknown,
  { mayKnow }: ConnectionsChoice,
  t: TFunction<"location">,
): string {
  switch (problemTypeOf(error)) {
    case problemTypes.sharedDevice:
      return t("connectionsKnow.sharedDevice");
    case problemTypes.childWithoutControl:
      return t("connectionsKnow.parentDecides");
    default:
      return mayKnow ? t("connectionsKnow.stillOn") : t("connectionsKnow.stillOff");
  }
}
