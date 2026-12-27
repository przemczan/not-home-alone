import { eq } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import { webhookOutbox, webhooks } from "./schema.ts";

/** Deletes the family's webhooks and their events; the deliveries go with either. */
export function deleteWebhookData(tx: Db, familyId: string): void {
  tx.delete(webhookOutbox).where(eq(webhookOutbox.familyId, familyId)).run();
  tx.delete(webhooks).where(eq(webhooks.familyId, familyId)).run();
}
