import { z } from "zod";

/** A connection an item was added or changed through (docs/integrations/spec.md#what-an-item-was-made-through). */
export const throughConnectionSchema = z
  .strictObject({
    id: z.string().describe("The connection's id."),
    name: z.string().describe("The connection's name now, or its last one once it has ended."),
    memberId: z
      .uuid()
      .nullable()
      .describe("The member an assistant acts as; null for an integration session."),
  })
  .describe("The connection.");
export type ThroughConnection = z.infer<typeof throughConnectionSchema>;

/** What an item's answer says of the connections it was made through; both left out for none. */
export const madeThroughFields = {
  addedThrough: throughConnectionSchema
    .optional()
    .describe("The connection the item was added through; left out when added directly."),
  changedThrough: throughConnectionSchema
    .optional()
    .describe(
      "The connection the item was last changed through; left out once it is changed directly.",
    ),
};
