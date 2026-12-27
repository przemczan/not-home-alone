import type { Webhook } from "../domain/webhook.ts";

export interface WebhookRepository {
  /** The family's webhooks, the oldest made first. */
  list(familyId: string): readonly Webhook[];
  find(familyId: string, webhookId: string): Webhook | undefined;
  add(webhook: Webhook): void;
  /** Stores the webhook over the one with its id. */
  save(webhook: Webhook): void;
  /** Its deliveries go with it. */
  delete(familyId: string, webhookId: string): void;
  /** Forgets the replaced secrets that no longer sign. */
  forgetExpiredSecrets(familyId: string, now: Date): void;
}
