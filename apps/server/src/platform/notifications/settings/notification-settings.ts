import type {
  NotificationEmailAvailability,
  NotificationEmailUnavailability,
  NotificationSettings as NotificationSettingsBody,
} from "@nothomealone/contracts";
import type { ModuleAccess } from "../../live-updates/audience-filter.ts";
import { typeReaches } from "../notification-delivery.ts";
import type { NotificationRecipient } from "../notification-recipients.ts";
import type {
  NotificationTypeRegistry,
  RegisteredNotificationType,
} from "../notification-types.ts";
import { DEFAULT_QUIET_HOURS, formatTimeOfDay, parseTimeOfDay } from "./quiet-hours.ts";
import {
  DEFAULT_TYPE_CHANNELS,
  type NotificationSettingsStore,
  type TypeChannels,
} from "./settings-store.ts";

/** No type has the name, or the member may not receive it now. */
export class NotificationTypeNotFoundError extends Error {
  override readonly name = "NotificationTypeNotFoundError";
}

/** Quiet hours whose start and end are the same time, which would be all day or none. */
export class EqualQuietHoursError extends Error {
  override readonly name = "EqualQuietHoursError";
}

/** Email switched on for a type that offers none, such as chat's. */
export class EmailNotOfferedError extends Error {
  override readonly name = "EmailNotOfferedError";
}

/** Email switched on while it can't be sent to the member: no mail server, or no confirmed email. */
export class NotificationEmailUnavailableError extends Error {
  override readonly name = "NotificationEmailUnavailableError";
  readonly reason: NotificationEmailUnavailability;

  constructor(reason: NotificationEmailUnavailability) {
    super(
      reason === "email-not-set"
        ? "Email isn't set up on this server, so notifications can't be emailed."
        : "You have no confirmed email, so notifications can't be emailed to you.",
    );
    this.reason = reason;
  }
}

/** A type's channels as the member changes them; `email` left out keeps it as it is. */
export interface TypeChannelsChange {
  readonly inApp: boolean;
  readonly push: boolean;
  readonly email?: boolean | undefined;
}

/** Quiet hours as the member sets them, in `HH:MM` on their own wall clock. */
export interface QuietHoursChange {
  readonly enabled: boolean;
  readonly from: string;
  readonly to: string;
}

export interface NotificationSettingsDependencies {
  readonly store: NotificationSettingsStore;
  readonly types: NotificationTypeRegistry;
  readonly moduleAccess: ModuleAccess;
  /** Whether a mail server is set, so an email can be sent at all; read at each call. */
  readonly emailAvailable: () => boolean;
}

/**
 * A member's own notification settings (docs/notifications/spec.md#settings-and-quiet-hours): in-app,
 * push and email for each type they may receive now, and their quiet hours.
 */
export class NotificationSettings {
  readonly #store: NotificationSettingsStore;
  readonly #types: NotificationTypeRegistry;
  readonly #moduleAccess: ModuleAccess;
  readonly #emailAvailable: () => boolean;

  constructor(dependencies: NotificationSettingsDependencies) {
    this.#store = dependencies.store;
    this.#types = dependencies.types;
    this.#moduleAccess = dependencies.moduleAccess;
    this.#emailAvailable = dependencies.emailAvailable;
  }

  /**
   * The member's settings: each type they may receive now, the platform's first, with its
   * channels; their quiet hours, 22:00–07:00 offered while off and never set; their time zone;
   * and whether email can reach them. A stored email switch is answered as stored while email is
   * unavailable, and applies again once it is available.
   */
  forMember(member: NotificationRecipient): NotificationSettingsBody {
    const changed = this.#store.changedTypes(member.memberId);
    const quietHours = this.#store.quietHours(member.memberId) ?? {
      enabled: false,
      ...DEFAULT_QUIET_HOURS,
    };
    return {
      timeZone: member.timeZone,
      quietHours: {
        enabled: quietHours.enabled,
        from: formatTimeOfDay(quietHours.startMinute),
        to: formatTimeOfDay(quietHours.endMinute),
      },
      emailAvailability: this.#emailAvailability(member),
      types: this.#reachableTypes(member).map((type) => {
        const channels = changed.get(type.type) ?? DEFAULT_TYPE_CHANNELS;
        return {
          type: type.type,
          moduleKey: type.moduleKey,
          namespace: type.namespace,
          labelKey: type.declaration.settingsLabelKey ?? type.declaration.titleKey,
          inApp: channels.inApp,
          push: channels.push,
          email: type.offersEmail && channels.email,
          emailOffered: type.offersEmail,
        };
      }),
    };
  }

  /**
   * Throws {@link NotificationTypeNotFoundError} for a type the member may not receive now,
   * {@link EmailNotOfferedError} for email on a type that offers none, and
   * {@link NotificationEmailUnavailableError} for email turned on while it can't reach the member.
   */
  setType(member: NotificationRecipient, type: string, change: TypeChannelsChange): void {
    const registered = this.#types.get(type);
    if (registered === undefined || !typeReaches(registered, member, this.#moduleAccess)) {
      throw new NotificationTypeNotFoundError(`You receive no notification type ${type}.`);
    }
    const stored = this.#store.typeChannels(member.memberId, type).email;
    if (change.email === true) {
      if (!registered.offersEmail) {
        throw new EmailNotOfferedError(`Notifications of type ${type} can't be emailed.`);
      }
      // Only turning it on is refused: a stored "on" is kept while another switch changes.
      const availability = this.#emailAvailability(member);
      if (!stored && availability !== "available") {
        throw new NotificationEmailUnavailableError(availability);
      }
    }
    const email = change.email ?? stored;
    const channels: TypeChannels = { inApp: change.inApp, push: change.push, email };
    this.#store.setTypeChannels(member.memberId, type, channels);
  }

  /** Throws {@link EqualQuietHoursError} when `from` and `to` are the same time. */
  setQuietHours(member: NotificationRecipient, change: QuietHoursChange): void {
    const startMinute = parseTimeOfDay(change.from);
    const endMinute = parseTimeOfDay(change.to);
    if (startMinute === endMinute) {
      throw new EqualQuietHoursError("Quiet hours can't start and end at the same time.");
    }
    this.#store.setQuietHours(member.memberId, { enabled: change.enabled, startMinute, endMinute });
  }

  #emailAvailability(member: NotificationRecipient): NotificationEmailAvailability {
    if (!this.#emailAvailable()) return "email-not-set";
    if (member.email === null) return "no-confirmed-email";
    return "available";
  }

  #reachableTypes(member: NotificationRecipient): readonly RegisteredNotificationType[] {
    return this.#types.all().filter((type) => typeReaches(type, member, this.#moduleAccess));
  }
}
