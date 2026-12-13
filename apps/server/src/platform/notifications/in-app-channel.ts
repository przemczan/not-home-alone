import type { DeliveredNotification, NotificationChannel } from "./notification-channel.ts";
import type { NotificationStore } from "./notification-store.ts";

/**
 * Tells members' open screens that their notifications changed, with the platform's
 * `notifications-changed` live event. A server command in its own process has no screens to tell,
 * so it passes one that does nothing.
 */
export type NotificationsChangedPublisher = (memberIds: readonly string[]) => void;

/** The in-app list: stores the batch, then tells the recipients' open screens. */
export class InAppChannel implements NotificationChannel {
  readonly key = "in-app";
  readonly #store: Pick<NotificationStore, "insert">;
  readonly #publishChanged: NotificationsChangedPublisher;

  constructor(
    store: Pick<NotificationStore, "insert">,
    publishChanged: NotificationsChangedPublisher,
  ) {
    this.#store = store;
    this.#publishChanged = publishChanged;
  }

  send(batch: readonly DeliveredNotification[]): void {
    this.#store.insert(batch);
    this.#publishChanged([
      ...new Set(batch.map((notification) => notification.recipient.memberId)),
    ]);
  }
}
