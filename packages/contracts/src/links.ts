import { z } from "zod";
import { moduleKeySchema } from "./modules.ts";

/**
 * Links between modules (docs/modules/decisions/0017-links-as-built.md): a stored link holds only
 * the target module's key and the item's id; the platform resolves it for a member on every read.
 */

export const LINK_ITEM_ID_MAX_LENGTH = 64;
export const LINK_TITLE_MAX_LENGTH = 200;
export const LINK_PATH_MAX_LENGTH = 2048;

export const storedLinkSchema = z
  .strictObject({
    module: moduleKeySchema.describe("The key of the module the linked item is in."),
    itemId: z
      .string()
      .min(1)
      .max(LINK_ITEM_ID_MAX_LENGTH)
      .describe("The linked item's id, in its own module."),
  })
  .describe("A link to another module's item, as it is stored: never its title or address.");

export type StoredLink = z.infer<typeof storedLinkSchema>;

const CONTROL_CHARACTER_PATTERN = /[\t\n\r]/;

/**
 * Whether the text is a path of this app: never another host, a scheme, or a line break. Starting
 * with one `/` rules out a scheme, such as `javascript:`, and browsers read `//` and `/\` as
 * another host.
 */
export function isAppPath(path: string): boolean {
  return (
    path.length <= LINK_PATH_MAX_LENGTH &&
    path.startsWith("/") &&
    !path.startsWith("//") &&
    !path.startsWith("/\\") &&
    !CONTROL_CHARACTER_PATTERN.test(path)
  );
}

export const linkPathSchema = z
  .string()
  .refine(isAppPath, "Must be a path of this app, such as /notes/<id>")
  .describe("The item's address in this app, such as `/notes/<id>`: a path, never another host.");

export const resolvedLinkSchema = z
  .discriminatedUnion("state", [
    z
      .strictObject({
        state: z.literal("available").describe("The member may open the item."),
        module: moduleKeySchema,
        itemId: storedLinkSchema.shape.itemId,
        title: z
          .string()
          .max(LINK_TITLE_MAX_LENGTH)
          .describe("The item's title as it is now; empty when the item has none."),
        path: linkPathSchema,
      })
      .describe("A link the member may open, with the item's title and address."),
    z
      .strictObject({
        state: z.literal("switched-off").describe("The item's module is switched off."),
        module: moduleKeySchema,
      })
      .describe("A link into a switched-off module: shown as plain text that can't be opened."),
    z
      .strictObject({
        state: z
          .literal("not-available")
          .describe(
            "The item is gone, private to someone else, or the member has none on its module.",
          ),
        module: moduleKeySchema,
      })
      .describe("A link the member can't open: shown as plain text, with no title."),
  ])
  .describe("A stored link as one member sees it now.");

export type ResolvedLink = z.infer<typeof resolvedLinkSchema>;
