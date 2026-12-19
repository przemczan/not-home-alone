import { LOCATION_MODULE_KEY } from "@nothomealone/contracts";
import type { ModulePlatform } from "../../../../platform/modules/index.ts";
import type {
  ChildLocationOff,
  ControlChange,
  LocationNotifications,
  LocationOffReminders,
} from "../../ports/location-notifications.ts";

// The notification types' names, `location.<name>` in full, as location.module.ts declares them.
export const CONTROL_HANDED_OVER = "control-handed-over";
export const CONTROL_TAKEN_BACK = "control-taken-back";
/** Its own body says 2 hours passed without a position; the phone's reports have bodies of their own. */
export const CHILD_LOCATION_OFF = "child-location-off";
/** What the Child reads when a Parent takes the decision back: their own words, not the Parents'. */
export const CONTROL_TAKEN_BACK_CHILD_BODY_KEY = "notifications.controlTakenBack.childBody";

/** The app's path of a Child's page, where a Parent sees their "Decides about their own location". */
function childPagePath(childId: string): string {
  return `/members/${childId}`;
}

const LOCATION_PATH = "/location";

const CHILD_LOCATION_OFF_BODY_KEYS: Readonly<Record<ChildLocationOff["reason"], string>> = {
  "location-off": "notifications.childLocationOff.locationOffBody",
  "permission-revoked": "notifications.childLocationOff.permissionRevokedBody",
};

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
