import { LOCATION_MODULE_KEY } from "@nothomealone/contracts";
import type { ModulePlatform } from "../../../../platform/modules/index.ts";
import { placePath } from "../../domain/places.ts";
import { reminderPath } from "../../domain/reminders.ts";
import type { CheckInPlace } from "../../domain/check-ins.ts";
import type { SwitchNotice } from "../../domain/switch-upgrade.ts";
import type {
  CheckInNotice,
  ChildLocationOff,
  ConnectionsNews,
  ControlChange,
  LocationNotifications,
  LocationOffReminders,
  PlaceAlertNotice,
  ReminderNotice,
} from "../../ports/location-notifications.ts";

// The notification types' names, `location.<name>` in full, as location.module.ts declares them.
export const CONTROL_HANDED_OVER = "control-handed-over";
export const CONTROL_TAKEN_BACK = "control-taken-back";
/** Its own body says no position came for 2 hours or more; the phone's reports have bodies of their own. */
export const CHILD_LOCATION_OFF = "child-location-off";
/** A place alert's types; each is about the place, its item id. */
export const ARRIVED = "arrived";
export const LEFT = "left";
/**
 * A check-in's type. It declares no body of its own: each notification names the one of its text
 * and place name, as the readers' clients render a key and its params with no nesting.
 */
export const CHECK_IN = "check-in";
/**
 * What connections may know of a member; each notification names the body of its news. It keeps the
 * name it had as home or away, which each member's notification settings are stored by.
 */
export const CONNECTIONS_NEWS = "home-or-away";
/** What a change of how location works means for the member; it names the body of its news itself. */
export const YOUR_LOCATION = "your-location";
/** A member's own reminder; it names the body of who arrived or left itself. */
export const REMINDER = "reminder";
/** What the Child reads when a Parent takes the decision back: their own words, not the Parents'. */
export const CONTROL_TAKEN_BACK_CHILD_BODY_KEY = "notifications.controlTakenBack.childBody";

/** A check-in's body, by its place name's kind, then its text: `notifications.checkIn.near.home`. */
function checkInBodyKey(text: string, place: CheckInPlace): string {
  const kind = { place: "atPlace", near: "near", unnamed: "unnamed" }[place.kind];
  return `notifications.checkIn.${kind}.${text}`;
}

/**
 * What opens a check-in: the map with the sender's card open. The map takes no position of its
 * own, so it shows the sender's latest, which the check-in's position usually is.
 */
function senderOnMapPath(senderId: string): string {
  return `${LOCATION_PATH}?${new URLSearchParams({ member: senderId }).toString()}`;
}

/** The app's path of a Child's page, where a Parent sees their "Decides about their own location". */
function childPagePath(childId: string): string {
  return `/members/${childId}`;
}

const LOCATION_PATH = "/location";
/** The member's own sharing, with what connections may know of them. */
const OWN_SHARING_PATH = "/location/sharing";

const CHILD_LOCATION_OFF_BODY_KEYS: Readonly<Record<ChildLocationOff["reason"], string>> = {
  "location-off": "notifications.childLocationOff.locationOffBody",
  "permission-revoked": "notifications.childLocationOff.permissionRevokedBody",
};

const CONNECTIONS_NEWS_BODY_KEYS: Readonly<Record<ConnectionsNews["kind"], string>> = {
  "turned-on": "notifications.connections.turnedOnBody",
  "turned-off": "notifications.connections.turnedOffBody",
  "child-decides": "notifications.connections.childDecidesBody",
  "parents-decide": "notifications.connections.parentsDecideBody",
  "place-ticked": "notifications.connections.placeTickedBody",
  "place-unticked": "notifications.connections.placeUntickedBody",
  "place-moved": "notifications.connections.placeMovedBody",
  "place-deleted": "notifications.connections.placeDeletedBody",
  "connection-may-know": "notifications.connections.connectionMayKnowBody",
  "ask-without-sharing": "notifications.connections.askWithoutSharingBody",
};

/** A body for each mix of what stopped or waits, such as `notifications.yourLocation.stopped.both`. */
function switchNewsBodyKey({ news, reminders, integrations }: SwitchNotice): string {
  if (news === "works" || news === "waits") return `notifications.yourLocation.reminders.${news}`;
  if (!integrations) return `notifications.yourLocation.${news}.reminders`;
  return `notifications.yourLocation.${news}.${reminders === 0 ? "integrations" : "both"}`;
}

/** Sends location's notifications through the platform's notifications port. */
export class PlatformLocationNotifications implements LocationNotifications {
  readonly #notifications: ModulePlatform["notifications"];

  constructor(notifications: ModulePlatform["notifications"]) {
    this.#notifications = notifications;
  }

  async controlHandedOver(change: ControlChange): Promise<void> {
    await this.#toOtherParents(CONTROL_HANDED_OVER, change);
  }

  async controlTakenBack(change: ControlChange): Promise<void> {
    await this.#toOtherParents(CONTROL_TAKEN_BACK, change);
    await this.#notifications.notify({
      type: `${LOCATION_MODULE_KEY}.${CONTROL_TAKEN_BACK}`,
      recipients: { kind: "members", memberIds: [change.childId] },
      params: paramsOf(change),
      bodyKey: CONTROL_TAKEN_BACK_CHILD_BODY_KEY,
      link: LOCATION_PATH,
    });
  }

  async childLocationOff(off: ChildLocationOff): Promise<void> {
    if (off.parentIds.length === 0) return;
    await this.#notifications.notify({
      type: `${LOCATION_MODULE_KEY}.${CHILD_LOCATION_OFF}`,
      recipients: { kind: "members", memberIds: off.parentIds },
      itemId: off.childId,
      params: { childName: off.childName },
      bodyKey: CHILD_LOCATION_OFF_BODY_KEYS[off.reason],
      link: LOCATION_PATH,
    });
  }

  async placeAlert(notice: PlaceAlertNotice): Promise<void> {
    if (notice.recipientIds.length === 0) return;
    await this.#notifications.notify({
      type: `${LOCATION_MODULE_KEY}.${notice.kind === "arrived" ? ARRIVED : LEFT}`,
      recipients: { kind: "members", memberIds: notice.recipientIds },
      itemId: notice.placeId,
      params: { memberName: notice.memberName, placeName: notice.placeName },
      link: placePath(notice.placeId),
    });
  }

  checkIn(notice: CheckInNotice): Promise<void> {
    const { position, place } = notice;
    return this.#notifications.notify({
      type: `${LOCATION_MODULE_KEY}.${CHECK_IN}`,
      recipients: { kind: "members", memberIds: notice.recipientIds },
      // The row keeps the position, as location stores nothing of a check-in (docs/location/api.md).
      params: {
        memberName: notice.senderName,
        text: notice.text,
        latitude: position.latitude,
        longitude: position.longitude,
        accuracyM: position.accuracyM,
        recordedAt: position.recordedAt.toISOString(),
        ...(place.kind === "place" ? { place: place.place.name, placeId: place.place.id } : {}),
        ...(place.kind === "near" ? { near: place.near } : {}),
      },
      bodyKey: checkInBodyKey(notice.text, place),
      link: senderOnMapPath(notice.senderId),
    });
  }

  async connectionsNews(news: ConnectionsNews, recipientIds: readonly string[]): Promise<void> {
    if (recipientIds.length === 0) return;
    const { kind, ...params } = news;
    await this.#notifications.notify({
      type: `${LOCATION_MODULE_KEY}.${CONNECTIONS_NEWS}`,
      recipients: { kind: "members", memberIds: recipientIds },
      params,
      bodyKey: CONNECTIONS_NEWS_BODY_KEYS[kind],
      link: OWN_SHARING_PATH,
    });
  }

  async locationSwitchNews(notice: SwitchNotice, memberId: string): Promise<void> {
    await this.#notifications.notify({
      type: `${LOCATION_MODULE_KEY}.${YOUR_LOCATION}`,
      recipients: { kind: "members", memberIds: [memberId] },
      params: notice.reminders === 0 ? {} : { count: notice.reminders },
      bodyKey: switchNewsBodyKey(notice),
      link: OWN_SHARING_PATH,
    });
  }

  reminderCame(notice: ReminderNotice): Promise<void> {
    const who = notice.aboutOwner ? "you" : "other";
    return this.#notifications.notify({
      type: `${LOCATION_MODULE_KEY}.${REMINDER}`,
      recipients: { kind: "members", memberIds: [notice.ownerId] },
      itemId: notice.reminderId,
      params: { text: notice.text, memberName: notice.memberName, placeName: notice.placeName },
      bodyKey: `notifications.reminder.${who}.${notice.when === "arrive" ? "arrived" : "left"}`,
      link: reminderPath(notice.reminderId),
    });
  }

  reminderDeleted(reminderId: string): void {
    this.#notifications.withdraw({ moduleKey: LOCATION_MODULE_KEY, itemId: reminderId });
  }

  placeDeleted(placeId: string): void {
    this.#notifications.withdraw({ moduleKey: LOCATION_MODULE_KEY, itemId: placeId });
  }

  async #toOtherParents(name: string, change: ControlChange): Promise<void> {
    if (change.otherParentIds.length === 0) return;
    await this.#notifications.notify({
      type: `${LOCATION_MODULE_KEY}.${name}`,
      recipients: { kind: "members", memberIds: change.otherParentIds },
      params: paramsOf(change),
      link: childPagePath(change.childId),
    });
  }
}

function paramsOf(change: ControlChange): Record<string, string> {
  return { parentName: change.parentName, childName: change.childName };
}

/** Keeps each Child's `child-location-off` reminder on the platform's reminder timer. */
export class PlatformLocationOffReminders implements LocationOffReminders {
  readonly #reminders: ModulePlatform["reminders"];
  readonly #db: ModulePlatform["database"]["db"];

  constructor(platform: Pick<ModulePlatform, "reminders" | "database">) {
    this.#reminders = platform.reminders;
    this.#db = platform.database.db;
  }

  remindAt(reminder: {
    readonly childId: string;
    readonly childName: string;
    readonly parentIds: readonly string[];
    readonly moment: Date;
  }): void {
    this.#reminders.replaceForItem(this.#db, {
      moduleKey: LOCATION_MODULE_KEY,
      itemId: reminder.childId,
      reminders: reminder.parentIds.map((memberId) => ({
        memberId,
        type: `${LOCATION_MODULE_KEY}.${CHILD_LOCATION_OFF}`,
        moment: reminder.moment,
        params: { childName: reminder.childName },
        link: LOCATION_PATH,
      })),
    });
  }

  cancel(childId: string): void {
    this.#reminders.removeForItem(this.#db, { moduleKey: LOCATION_MODULE_KEY, itemId: childId });
  }
}
