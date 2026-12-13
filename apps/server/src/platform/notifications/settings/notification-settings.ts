import type { NotificationSettings as NotificationSettingsBody } from "@nothomealone/contracts";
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
}

/**
 * A member's own notification settings (docs/notifications/spec.md#settings-and-quiet-hours): in-app
 * and push for each type they may receive now, and their quiet hours.
 */
export class NotificationSettings {
  readonly #store: NotificationSettingsStore;
  readonly #types: NotificationTypeRegistry;
  readonly #moduleAccess: ModuleAccess;

  constructor(dependencies: NotificationSettingsDependencies) {
    this.#store = dependencies.store;
    this.#types = dependencies.types;
    this.#moduleAccess = dependencies.moduleAccess;
  }

  /**
   * The member's settings: each type they may receive now, the platform's first, with its
   * channels; their quiet hours, 22:00–07:00 offered while off and never set; and their time zone.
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
      types: this.#reachableTypes(member).map((type) => ({
        type: type.type,
        moduleKey: type.moduleKey,
        namespace: type.namespace,
        labelKey: type.declaration.settingsLabelKey ?? type.declaration.titleKey,
        ...(changed.get(type.type) ?? DEFAULT_TYPE_CHANNELS),
      })),
    };
  }

  /** Throws {@link NotificationTypeNotFoundError} for a type the member may not receive now. */
  setType(member: NotificationRecipient, type: string, channels: TypeChannels): void {
    const registered = this.#types.get(type);
    if (registered === undefined || !typeReaches(registered, member, this.#moduleAccess)) {
      throw new NotificationTypeNotFoundError(`You receive no notification type ${type}.`);
    }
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

  #reachableTypes(member: NotificationRecipient): readonly RegisteredNotificationType[] {
    return this.#types.all().filter((type) => typeReaches(type, member, this.#moduleAccess));
  }
}
