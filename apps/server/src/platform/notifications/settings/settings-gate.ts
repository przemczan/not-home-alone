import type { NotificationGate, NotificationGateQuestion } from "../notification-channel.ts";
import { isWithinQuietHours } from "./quiet-hours.ts";
import type { NotificationSettingsStore } from "./settings-store.ts";

/**
 * The gate of members' notification settings (docs/notifications/spec.md#settings-and-quiet-hours):
 * the in-app list unless the member switched it off for the type; every other channel is a push,
 * sent unless switched off for the type or during the member's quiet hours, and never later. It
 * reads the store on each call, at most two primary-key lookups on synchronous SQLite.
 */
export class SettingsGate implements NotificationGate {
  readonly #store: NotificationSettingsStore;

  constructor(store: NotificationSettingsStore) {
    this.#store = store;
  }

  allows({ recipient, type, channel, at }: NotificationGateQuestion): boolean {
    const channels = this.#store.typeChannels(recipient.memberId, type.type);
    if (channel === "in-app") return channels.inApp;
    if (!channels.push) return false;
    const quietHours = this.#store.quietHours(recipient.memberId);
    return (
      quietHours === undefined ||
      !quietHours.enabled ||
      !isWithinQuietHours(at, recipient.timeZone, quietHours.startMinute, quietHours.endMinute)
    );
  }
}
