import type { CheckInPlace, CheckInPosition } from "../domain/check-ins.ts";
import type { SwitchNotice } from "../domain/switch-upgrade.ts";

/** A change of a Child's "Decides about their own location", by a Parent. */
export interface ControlChange {
  readonly parentId: string;
  readonly parentName: string;
  readonly childId: string;
  readonly childName: string;
  /** The family's other Parents, who are told. */
  readonly otherParentIds: readonly string[];
}

/** A Child without control whose phone reported their location off, for the Parents who see them. */
export interface ChildLocationOff {
  readonly childId: string;
  readonly childName: string;
  readonly reason: "location-off" | "permission-revoked";
  readonly parentIds: readonly string[];
}

/** A member arrived at or left a place, for the members who chose to be told and are shared with. */
export interface PlaceAlertNotice {
  readonly kind: "arrived" | "left";
  readonly placeId: string;
  readonly placeName: string;
  readonly memberName: string;
  readonly recipientIds: readonly string[];
}

/** A reminder that comes, for its owner alone. It never names the linked item. */
export interface ReminderNotice {
  readonly reminderId: string;
  readonly ownerId: string;
  readonly text: string;
  readonly when: "arrive" | "leave";
  /** Whether the owner is who arrived or left. */
  readonly aboutOwner: boolean;
  readonly memberName: string;
  readonly placeName: string;
}

/** A check-in, for the members the sender picked. */
export interface CheckInNotice {
  readonly senderId: string;
  readonly senderName: string;
  /** One of the app's fixed check-in texts, by its key, such as `home`. */
  readonly text: string;
  readonly position: CheckInPosition;
  readonly place: CheckInPlace;
  readonly recipientIds: readonly string[];
}

/**
 * News of what connections may know of the places a member is at
 * (docs/integrations/decisions/0008-places-for-connections.md), for the members it concerns: the
 * names their bodies give, by the news.
 */
export type ConnectionsNews =
  /** A Parent set the choice of the Child told. */
  | { readonly kind: "turned-on" | "turned-off"; readonly parentName: string }
  /** The Child told decides about it from now on. */
  | { readonly kind: "child-decides"; readonly parentName: string }
  /** The Parents told decide about the Child's from now on. */
  | { readonly kind: "parents-decide"; readonly childName: string }
  /** What became of a ticked place, and so what is known of those told. */
  | {
      readonly kind: "place-ticked" | "place-unticked" | "place-moved" | "place-deleted";
      readonly memberName: string;
      readonly placeName: string;
    }
  | { readonly kind: "connection-may-know"; readonly connectionName: string }
  /** The yes of those told is from before it could cover sending without sharing. */
  | { readonly kind: "ask-without-sharing" };

/** The module's notifications (docs/location/spec.md#notifications). */
export interface LocationNotifications {
  /** Tells the other Parents that the Parent let the Child decide about their own location. */
  controlHandedOver(change: ControlChange): Promise<void>;
  /** Tells the other Parents, and the Child in their own words, that the Parent took it back. */
  controlTakenBack(change: ControlChange): Promise<void>;
  /** Tells the Parents at once that the Child's phone reported their location off. */
  childLocationOff(off: ChildLocationOff): Promise<void>;
  /** Tells the recipients that the member arrived at or left the place. */
  placeAlert(notice: PlaceAlertNotice): Promise<void>;
  /**
   * Tells the recipients of the check-in, the position kept in the notification. Unlike the others
   * it is called inside the check-in's transaction, as its last step: the in-app rows are written
   * in it, a throw rolls the check-in's chat post back, and the pushes, which can't be taken back,
   * leave only once the transaction is done, as it holds the thread till then. What it answers
   * settles once every channel has, never rejecting for a channel's failure.
   */
  checkIn(notice: CheckInNotice): Promise<void>;
  /** Tells the recipients the news of what connections may know of them, or of their Child. */
  connectionsNews(news: ConnectionsNews, recipientIds: readonly string[]): Promise<void>;
  /** Tells the member what the upgrade to the one switch changed for them. */
  locationSwitchNews(notice: SwitchNotice, memberId: string): Promise<void>;
  /**
   * Tells the owner that their reminder comes. As a check-in's, it is called inside the transaction
   * that detects the arrival, so the reminder is marked used and told, or neither.
   */
  reminderCame(notice: ReminderNotice): Promise<void>;
  /** Takes back the notifications of a deleted reminder. */
  reminderDeleted(reminderId: string): void;
  /** Takes back the notifications about a deleted place. */
  placeDeleted(placeId: string): void;
}

/**
 * The `child-location-off` reminder of each Child without control, which tells the Parents once
 * its phone is silent for too long. Writes go through the caller's transaction.
 */
export interface LocationOffReminders {
  /** Replaces the Child's reminder with one for these Parents at `moment`; none for no Parents. */
  remindAt(reminder: {
    readonly childId: string;
    readonly childName: string;
    readonly parentIds: readonly string[];
    readonly moment: Date;
  }): void;
  /** Removes the Child's reminder, if any. */
  cancel(childId: string): void;
}
