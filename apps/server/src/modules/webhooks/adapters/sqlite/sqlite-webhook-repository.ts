import { and, asc, eq, lte, sql } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { Webhook } from "../../domain/webhook.ts";
import type { WebhookRepository } from "../../ports/webhook-repository.ts";
import { webhooks } from "./schema.ts";

type WebhookRow = typeof webhooks.$inferSelect;

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteWebhookRepository implements WebhookRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(familyId: string): readonly Webhook[] {
    return this.#db
      .select()
      .from(webhooks)
      .where(eq(webhooks.familyId, familyId))
      .orderBy(asc(webhooks.createdAt), asc(sql`rowid`))
      .all()
      .map(toWebhook);
  }

  find(familyId: string, webhookId: string): Webhook | undefined {
    const row = this.#db.select().from(webhooks).where(isWebhook(familyId, webhookId)).get();
    return row === undefined ? undefined : toWebhook(row);
  }

  add(webhook: Webhook): void {
    this.#db.insert(webhooks).values(toRow(webhook)).run();
  }

  save(webhook: Webhook): void {
    this.#db
      .update(webhooks)
      .set(toRow(webhook))
      .where(isWebhook(webhook.familyId, webhook.id))
      .run();
  }

  delete(familyId: string, webhookId: string): void {
    this.#db.delete(webhooks).where(isWebhook(familyId, webhookId)).run();
  }

  forgetExpiredSecrets(familyId: string, now: Date): void {
    this.#db
      .update(webhooks)
      .set({ previousSecret: null, previousSecretUntil: null })
      .where(and(eq(webhooks.familyId, familyId), lte(webhooks.previousSecretUntil, now)))
      .run();
  }
}

function isWebhook(familyId: string, webhookId: string) {
  return and(eq(webhooks.familyId, familyId), eq(webhooks.id, webhookId));
}

function toWebhook({ secret, previousSecret, previousSecretUntil, ...row }: WebhookRow): Webhook {
  return {
    ...row,
    secrets: {
      current: secret,
      previous:
        previousSecret === null || previousSecretUntil === null
          ? null
          : { sealed: previousSecret, until: previousSecretUntil },
    },
  };
}

function toRow({ secrets: { current, previous }, ...webhook }: Webhook): WebhookRow {
  return {
    ...webhook,
    secret: Buffer.from(current),
    previousSecret: previous === null ? null : Buffer.from(previous.sealed),
    previousSecretUntil: previous?.until ?? null,
  };
}
