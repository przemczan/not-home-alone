import type { Db } from "../../../../platform/database/open.ts";
import { families } from "../../../../platform/database/schema.ts";

/** The instance's one family (docs/product/decisions/0001-one-family-per-instance.md). */
export function instanceFamilyId(db: Db): string {
  const family = db.select({ id: families.id }).from(families).limit(1).get();
  if (family === undefined) throw new Error("The instance has no family");
  return family.id;
}
