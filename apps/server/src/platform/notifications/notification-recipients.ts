import type { Language } from "@nothomealone/translations";

/** A member as delivery needs them; accounts fills it in through {@link NotificationRecipients}. */
export interface NotificationRecipient {
  readonly memberId: string;
  readonly role: "parent" | "child";
  /** Marked admin; an `admins` type reaches only these. */
  readonly isAdmin: boolean;
  /** The member's language, or the instance's default when they chose none. */
  readonly language: Language;
  /** Disabled members still get their in-app notifications, to read once enabled again. */
  readonly disabled: boolean;
  /**
   * The member's IANA time zone, resolved: their own, or the family's while they picked none
   * (docs/accounts-and-access/decisions/0025-member-time-zone.md). Quiet hours follow it.
   */
  readonly timeZone: string;
  /**
   * The member's confirmed email, the only one a notification is emailed to; null while they have
   * none (docs/accounts-and-access/decisions/0027-confirmed-email.md).
   */
  readonly email: string | null;
}

/**
 * The family's members, a port the composition root fills in from accounts, as the platform never
 * imports a module (docs/architecture/decisions/0004-module-layers.md). A removed member is
 * never one.
 */
export interface NotificationRecipients {
  /** The members of these ids who are still in the family, in no particular order. */
  find(memberIds: readonly string[]): readonly NotificationRecipient[];
  /** Every member marked admin. */
  admins(): readonly NotificationRecipient[];
}

/** The values a notification's title and body put in their placeholders. */
export type NotificationParams = Readonly<Record<string, string | number>>;

/** Whom a notification is for: these members, or every admin. */
export type NotificationAudienceRequest =
  { readonly kind: "members"; readonly memberIds: readonly string[] } | { readonly kind: "admins" };

/** A notification to send, as a module or the platform asks for it. */
export interface NotificationRequest {
  /** The full type: `<moduleKey>.<name>`, or a platform type's name. */
  readonly type: string;
  readonly recipients: NotificationAudienceRequest;
  /** The module's item it is about, which `itemVisibleTo` and a withdrawal go by. */
  readonly itemId?: string;
  readonly params?: NotificationParams;
  /**
   * Another body text of the type's namespace for this notification alone, such as chat's for a
   * message of files only; the type's own `bodyKey` when left out.
   */
  readonly bodyKey?: string;
  /** The app's path that opens what it is about, starting with `/`. */
  readonly link?: string;
}

/** The notifications to take back, such as when their item is deleted or made private. */
export interface NotificationWithdrawal {
  readonly moduleKey: string;
  readonly itemId: string;
  /** Only these members' notifications; every member's when left out. */
  readonly memberIds?: readonly string[];
}

/** The notifications port the platform gives each module's composition root. */
export interface ModuleNotifications {
  /**
   * Sends a notification of one of the declared types to the members who may see its item. An
   * undeclared type throws, as a bug; a channel that fails is logged, never the caller's problem.
   */
  notify(request: NotificationRequest): Promise<void>;
  /** Takes back the item's notifications, which a module calls when the item goes or turns private. */
  withdraw(withdrawal: NotificationWithdrawal): void;
  /** Marks the member's notifications of the items read, such as once they read them in the module. */
  markRead(reading: NotificationsRead): void;
}

/** The notifications a member read in the module itself. */
export interface NotificationsRead {
  readonly moduleKey: string;
  readonly itemIds: readonly string[];
  readonly memberId: string;
}
