import type { LocationOffReason } from "./positions.ts";
import { isPlaceOf, type Reminder } from "./reminders.ts";
import type { StoredPlace } from "./places.ts";
import type { OwnSharingState, ShownState } from "./who-sees-whom.ts";

/** Why a reminder can't come now (docs/location/reminders.md#when-it-cant-work). */
export type NotWorking =
  | {
      readonly reason:
        | "place-deleted"
        | "no-place-of-the-kind"
        | "view-only"
        | "phone-location-off"
        | "phone-permission-missing"
        | "waiting-for-phone"
        | "app-too-old"
        | "no-android-phone"
        | "shared-device"
        | "person-not-sharing"
        | "person-not-shown"
        | "person-location-off";
    }
  /** `pausedUntil` while a pause holds their location, null for any other cause. */
  | { readonly reason: "own-location-not-used"; readonly pausedUntil: Date | null }
  | { readonly reason: "person-paused"; readonly pausedUntil: Date };

/** What the server knows of the owner's own phones and sharing, which reminders about them need. */
export interface OwnWorking {
  readonly canSendLocation: boolean;
  readonly sharing: OwnSharingState;
  /**
   * Whether their location is used for their reminders while nobody sees them: while it is On, but
   * never for a Child without control.
   */
  readonly ownLocationUsed: boolean;
  readonly pausedUntil: Date | null;
  /** What each of their live app sessions that reported whether it can send said. */
  readonly phones: readonly {
    readonly canSend: boolean;
    readonly toldToSend: boolean;
  }[];
  /** Whether a live app session of theirs never reported whether it can send. */
  readonly hasSilentApp: boolean;
  readonly phoneOff: LocationOffReason | null;
  /** Whether they ask from a session on a shared device, which never sends. */
  readonly onSharedDevice: boolean;
}

/** What the owner's map shows of someone else: nothing more may be said of them. */
export interface PersonShown {
  readonly shown: ShownState | undefined;
  readonly locationOff: boolean;
}

export type SubjectWorking =
  { readonly kind: "own"; readonly own: OwnWorking } | ({ readonly kind: "other" } & PersonShown);

/** Null while the reminder can come, and for a one-time one that came. */
export function whyNotWorking(
  reminder: Pick<Reminder, "status" | "place">,
  places: readonly StoredPlace[],
  subject: SubjectWorking,
): NotWorking | null {
  if (reminder.status === "came") return null;
  if (!places.some((place) => isPlaceOf(reminder.place, place))) {
    return {
      reason: reminder.place.kind === "place" ? "place-deleted" : "no-place-of-the-kind",
    };
  }
  return subject.kind === "own" ? whyOwnNotWorking(subject.own) : whyPersonNotWorking(subject);
}

function whyOwnNotWorking(own: OwnWorking): NotWorking | null {
  if (!own.canSendLocation) return { reason: "view-only" };
  // While they share, any app sends, an older one too.
  if (own.sharing !== "on") {
    if (!own.ownLocationUsed) {
      return { reason: "own-location-not-used", pausedUntil: own.pausedUntil };
    }
    const able = own.phones.filter((phone) => phone.canSend);
    if (able.length === 0) {
      if (own.hasSilentApp) return { reason: "app-too-old" };
      return { reason: own.onSharedDevice ? "shared-device" : "no-android-phone" };
    }
    if (!able.some((phone) => phone.toldToSend)) return { reason: "waiting-for-phone" };
  }
  if (own.phoneOff === "location-off") return { reason: "phone-location-off" };
  if (own.phoneOff === "permission-revoked") return { reason: "phone-permission-missing" };
  return null;
}

function whyPersonNotWorking({ shown, locationOff }: PersonShown): NotWorking | null {
  if (shown === undefined) return { reason: "person-not-shown" };
  if (shown.kind === "paused") return { reason: "person-paused", pausedUntil: shown.until };
  if (shown.kind === "not-sharing") return { reason: "person-not-sharing" };
  return locationOff ? { reason: "person-location-off" } : null;
}
