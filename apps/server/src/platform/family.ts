import { randomUUID } from "node:crypto";
import type { Db } from "./database/open.ts";
import { families } from "./database/schema.ts";

/**
 * The instance's one family (docs/product/decisions/0001-one-family-per-instance.md): created on
 * the first start, and the same one on every start after.
 */
export function ensureInstanceFamily(db: Db, now: () => Date = () => new Date()): string {
  return db.transaction((tx) => {
    const existing = tx.select({ id: families.id }).from(families).limit(1).get();
    if (existing !== undefined) return existing.id;
    const id = randomUUID();
    tx.insert(families).values({ id, createdAt: now() }).run();
    return id;
  });
}
