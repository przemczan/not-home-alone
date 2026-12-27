import type { Webhook } from "../domain/webhook.ts";

/** Where a request came from, as the audit log records it. */
export interface RequestOrigin {
  readonly ip: string | null;
  readonly userAgent: string | null;
}

/** The admin who asked for a change, and from where. */
export interface AskingAdmin {
  readonly familyId: string;
  readonly memberId: string;
  readonly origin: RequestOrigin;
}

/** The family's security audit log; each call is part of the caller's transaction. */
export interface WebhookAudit {
  made(admin: AskingAdmin, webhook: Webhook): void;
  changed(admin: AskingAdmin, before: Webhook, after: Webhook): void;
  secretReplaced(admin: AskingAdmin, webhook: Webhook): void;
  ended(admin: AskingAdmin, webhook: Webhook): void;
}
