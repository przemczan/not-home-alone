import { LOCATION_MODULE_KEY } from "@nothomealone/contracts";
import type { ModulePlatform } from "../../../../platform/modules/index.ts";
import type { ControlChange, LocationNotifications } from "../../ports/location-notifications.ts";

// The notification types' names, `location.<name>` in full, as location.module.ts declares them.
export const CONTROL_HANDED_OVER = "control-handed-over";
export const CONTROL_TAKEN_BACK = "control-taken-back";
/** What the Child reads when a Parent takes the decision back: their own words, not the Parents'. */
export const CONTROL_TAKEN_BACK_CHILD_BODY_KEY = "notifications.controlTakenBack.childBody";

/** The app's path of a Child's page, where a Parent sees their "Decides about their own location". */
function childPagePath(childId: string): string {
  return `/members/${childId}`;
}

const LOCATION_PATH = "/location";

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
