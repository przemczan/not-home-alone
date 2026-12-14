import { randomUUID } from "node:crypto";
import type { Clock } from "../clock.ts";
import { mayReach, type ModuleAccess } from "../live-updates/audience-filter.ts";
import type { Logger } from "../logger.ts";
import type {
  DeliveredNotification,
  NotificationChannel,
  NotificationGate,
} from "./notification-channel.ts";
import type {
  NotificationRecipient,
  NotificationRecipients,
  NotificationRequest,
} from "./notification-recipients.ts";
import type { NotificationTypeRegistry, RegisteredNotificationType } from "./notification-types.ts";

export interface NotificationDeliveryDependencies {
  readonly familyId: string;
  readonly clock: Clock;
  readonly types: NotificationTypeRegistry;
  /** The modules' state now, as the live-updates filter reads it. */
  readonly moduleAccess: ModuleAccess;
  readonly recipients: NotificationRecipients;
  readonly gate: NotificationGate;
  /** Every channel, in the order they are sent to. */
  readonly channels: readonly NotificationChannel[];
  readonly logger: Logger;
}

/**
 * Sends every notification, a module's or the platform's (docs/notifications/spec.md#delivery): to
 * the requested members who may see its module and its item now, then through each channel to
 * those its gate allows.
 */
export class NotificationDelivery {
  readonly #dependencies: NotificationDeliveryDependencies;

  constructor(dependencies: NotificationDeliveryDependencies) {
    this.#dependencies = dependencies;
  }

  /**
   * Throws at once for an undeclared type or a link that isn't an app path, as bugs; what it
   * answers settles once every channel has, and never rejects for a channel's failure.
   */
  deliver(request: NotificationRequest): Promise<void> {
    const type = this.#dependencies.types.get(request.type);
    if (type === undefined) {
      throw new Error(`No module or the platform declares the notification type ${request.type}`);
    }
    if (request.link !== undefined && !isAppPath(request.link)) {
      throw new Error(`The notification link ${JSON.stringify(request.link)} is not an app path`);
    }
    const recipients = this.#recipientsOf(type, request);
    if (recipients.length === 0) return Promise.resolve();
    const createdAt = this.#dependencies.clock.now();
    const batch = recipients.map((recipient): DeliveredNotification => ({
      id: randomUUID(),
      familyId: this.#dependencies.familyId,
      recipient,
      type,
      itemId: request.itemId ?? null,
      params: request.params ?? {},
      ...(request.bodyKey === undefined ? {} : { bodyKey: request.bodyKey }),
      link: request.link ?? null,
      createdAt,
    }));
    return this.#sendToChannels(type, batch, createdAt);
  }

  #recipientsOf(
    type: RegisteredNotificationType,
    request: NotificationRequest,
  ): readonly NotificationRecipient[] {
    const { recipients, moduleAccess } = this.#dependencies;
    const requested =
      request.recipients.kind === "admins"
        ? recipients.admins()
        : recipients.find(request.recipients.memberIds);
    const { declaration } = type;
    const { itemId } = request;
    return requested.filter(
      (recipient) =>
        typeReaches(type, recipient, moduleAccess) &&
        (itemId === undefined ||
          declaration.itemVisibleTo === undefined ||
          declaration.itemVisibleTo(itemId, recipient)),
    );
  }

  async #sendToChannels(
    type: RegisteredNotificationType,
    batch: readonly DeliveredNotification[],
    at: Date,
  ): Promise<void> {
    const { channels, gate, logger } = this.#dependencies;
    await Promise.all(
      channels.map(async (channel) => {
        try {
          const allowed = batch.filter((notification) =>
            gate.allows({ recipient: notification.recipient, type, channel: channel.key, at }),
          );
          if (allowed.length > 0) await channel.send(allowed);
        } catch (error) {
          logger.error(
            { err: error, channel: channel.key, type: type.type },
            "A notification channel failed to send",
          );
        }
      }),
    );
  }
}

/**
 * Whether the type's notifications may reach the member now, whatever their item: an `admins` type
 * only an admin, and a module's type, as the live-updates stream filters, only while the module is
 * on and the member's permission isn't none. A platform type skips the module gate.
 */
export function typeReaches(
  type: RegisteredNotificationType,
  recipient: NotificationRecipient,
  moduleAccess: ModuleAccess,
): boolean {
  const { moduleKey, declaration } = type;
  return (
    (declaration.audience === "members" || recipient.isAdmin) &&
    (moduleKey === null ||
      mayReach({ moduleKey, audience: { kind: "module" } }, recipient, moduleAccess))
  );
}

/** A path of the app itself, never another site's address such as `//elsewhere.example`. */
export function isAppPath(link: string): boolean {
  return link.startsWith("/") && !link.startsWith("//") && !link.startsWith("/\\");
}
