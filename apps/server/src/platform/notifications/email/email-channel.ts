import type { Email, RenderedEmail } from "../../email/index.ts";
import type { Logger } from "../../logger.ts";
import {
  bodyKeyOf,
  type DeliveredNotification,
  type NotificationChannel,
} from "../notification-channel.ts";
import type { NotificationTextLimits, NotificationTextRenderer } from "../notification-text.ts";
import { PLATFORM_NOTIFICATION_NAMESPACE } from "../platform-notification-types.ts";
import type { SendQueue } from "../send-queue.ts";

/** The longest subject an email gets; mail readers cut longer ones anyway. */
export const EMAIL_SUBJECT_MAX_LENGTH = 200;

const EMAIL_TEXT_LIMITS: NotificationTextLimits = { titleMaxLength: EMAIL_SUBJECT_MAX_LENGTH };

/** Where an email of a notification with no link of its own leads. */
const NOTIFICATIONS_PATH = "/notifications";

/** Where the member turns a type's emails off. */
const NOTIFICATION_SETTINGS_PATH = "/account/notifications";

export interface EmailChannelDependencies {
  readonly email: Email;
  readonly texts: Pick<NotificationTextRenderer, "render" | "text">;
  readonly queue: SendQueue;
  readonly logger: Logger;
}

/**
 * Email (docs/notifications/decisions/0009-email-channel.md): each notification the gate lets
 * through is emailed once to its recipient's confirmed email, in their language and the shared
 * layout. Sending is queued, so `send` answers at once and a slow mail server never delays an API
 * answer or the other channels; a failed email is logged and never retried.
 */
export class EmailChannel implements NotificationChannel {
  readonly key = "email";
  readonly #dependencies: EmailChannelDependencies;

  constructor(dependencies: EmailChannelDependencies) {
    this.#dependencies = dependencies;
  }

  send(batch: readonly DeliveredNotification[]): void {
    const { email, queue } = this.#dependencies;
    if (!email.sender.isSet()) return;
    for (const notification of batch) {
      // A disabled member can't sign in, so the email's link would lead nowhere they can open.
      const address = notification.recipient.email;
      if (notification.recipient.disabled || address === null) continue;
      queue.add(() => this.#email(notification, address));
    }
  }

  async #email(notification: DeliveredNotification, to: string): Promise<void> {
    const { email, logger } = this.#dependencies;
    const result = await email.sender.send({ to, ...this.#rendered(notification) });
    if (result.sent) return;
    // Never the address: logs are read by admins who need not know members' emails.
    logger.warn(
      { notificationId: notification.id, type: notification.type.type, reason: result.reason },
      "A notification email wasn't sent",
    );
  }

  #rendered(notification: DeliveredNotification): RenderedEmail {
    const { email, texts } = this.#dependencies;
    const { type, recipient } = notification;
    const text = texts.render(
      {
        namespace: type.namespace,
        titleKey: type.declaration.titleKey,
        bodyKey: bodyKeyOf(notification),
        params: notification.params,
      },
      recipient.language,
      EMAIL_TEXT_LIMITS,
    );
    const typeName = texts.text(
      type.namespace,
      type.declaration.settingsLabelKey ?? type.declaration.titleKey,
      recipient.language,
      notification.params,
    );
    return email.layout.render(
      {
        namespace: PLATFORM_NOTIFICATION_NAMESPACE,
        subjectKey: "email.subject",
        paragraphKeys: text.body === "" ? [] : ["email.body"],
        params: { title: text.title, body: text.body, type: typeName },
        button: { labelKey: "email.button", path: notification.link ?? NOTIFICATIONS_PATH },
        footer: {
          whyKey: "email.why",
          link: { labelKey: "email.manage", path: NOTIFICATION_SETTINGS_PATH },
        },
      },
      recipient.language,
    );
  }
}
