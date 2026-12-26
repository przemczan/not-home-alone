import {
  itemNameSchema,
  itemNoteSchema,
  listIdSchema,
  quantitySchema,
  unitKeySchema,
} from "@nothomealone/contracts";
import { z } from "zod";
import {
  assistantAction,
  type AssistantContext,
  type ItemsMadeThrough,
  type ModuleAssistantActions,
} from "../../../../platform/modules/index.ts";
import type { Actor } from "../../application/actor.ts";
import type { AddItem } from "../../application/add-item.ts";
import type { GetList } from "../../application/get-list.ts";
import type { ListLists } from "../../application/list-lists.ts";
import { ShoppingListNotFound } from "../../domain/errors.ts";
import type { ShoppingItem } from "../../domain/shopping-item.ts";
import { shoppingListPath } from "../../domain/shopping-list-path.ts";
import type { ShoppingList } from "../../domain/shopping-list.ts";
import { answeringProblems } from "../http/problems.ts";

export interface ShoppingListAssistantServices {
  readonly listLists: ListLists;
  readonly getList: GetList;
  readonly addItem: AddItem;
  readonly madeThrough: Pick<ItemsMadeThrough, "of">;
}

const ITEMS_AT_ONCE = 30;

/** The most lists an answer names, as they come whole in every part of a cut one. */
const LISTS_NAMED = 50;

const addedItemSchema = z.strictObject({
  name: itemNameSchema,
  quantity: quantitySchema.optional(),
  unit: unitKeySchema.optional(),
  note: itemNoteSchema.optional(),
});

/** What assistants may do with the shopping lists (docs/integrations/assistants.md#actions). */
export function shoppingListAssistantActions(
  services: ShoppingListAssistantServices,
): ModuleAssistantActions {
  return {
    actions: [
      assistantAction({
        name: "list_shopping",
        title: "List the shopping lists",
        description:
          "The shopping lists, not the archived ones, each with how many items are to buy, and those items. Bought items are left out.",
        input: z.strictObject({ listId: listIdSchema.optional().describe("Only this list.") }),
        needs: "view",
        effect: "reads",
        run: (context, { listId }) =>
          answeringProblems(() => {
            const actor = actorIn(context);
            const lists = services.listLists
              .execute(actor)
              .filter(
                ({ list }) =>
                  list.archivedAt === null && (listId === undefined || list.id === listId),
              );
            if (listId !== undefined && lists.length === 0) throw new ShoppingListNotFound();
            const toBuy = lists.flatMap(({ list }) =>
              itemsToBuy(services.getList, actor, list.id).map((item) => ({ list, item })),
            );
            const madeThrough = services.madeThrough.of(toBuy.map(({ item }) => item.id));
            return {
              fields: {
                lists: lists.slice(0, LISTS_NAMED).map(({ list, openItemCount }) => ({
                  ...listOf(context, list),
                  toBuy: openItemCount,
                })),
                ...(lists.length > LISTS_NAMED
                  ? { moreLists: "There are more lists. Use find with a list's name." }
                  : {}),
              },
              items: toBuy.map(({ list, item }) => ({
                listId: list.id,
                list: list.name,
                ...itemOf(item),
                ...context.writtenBy({
                  kind: "member",
                  memberId: item.addedBy,
                  madeThrough: madeThrough.get(item.id),
                }),
              })),
            };
          }),
      }),
      assistantAction({
        name: "add_shopping_items",
        title: "Add items to a shopping list",
        description:
          "Adds items to a shopping list, by the list id list_shopping answers. An item already on the list is added again, not merged.",
        input: z.strictObject({
          listId: listIdSchema,
          items: z.array(addedItemSchema).min(1).max(ITEMS_AT_ONCE),
        }),
        needs: "edit",
        effect: "adds",
        run: (context, { listId, items }) =>
          answeringProblems(() => {
            const actor = actorIn(context);
            // The input's schema has checked every item, so only the list can refuse, at the first.
            const itemIds = items.map((item) => services.addItem.execute(actor, listId, item).id);
            return {
              fields: { listId, itemIds, link: context.link(shoppingListPath(listId)) },
            };
          }),
      }),
    ],
    readers: {
      "shopping-list": (context, listId) => {
        const actor = actorIn(context);
        const found = seenList(services.getList, actor, listId);
        if (found === undefined) return undefined;
        const { list } = found.summary;
        const items = found.items.filter((item) => item.bought === null);
        const madeThrough = services.madeThrough.of(items.map(({ id }) => id));
        return {
          fields: {
            ...listOf(context, list),
            ...(list.archivedAt === null ? {} : { archived: true }),
            toBuy: items.length,
          },
          items: items.map((item) => ({
            ...itemOf(item),
            ...context.writtenBy({
              kind: "member",
              memberId: item.addedBy,
              madeThrough: madeThrough.get(item.id),
            }),
          })),
        };
      },
    },
  };
}

function itemsToBuy(getList: GetList, actor: Actor, listId: string): readonly ShoppingItem[] {
  return getList.execute(actor, listId).items.filter((item) => item.bought === null);
}

function seenList(getList: GetList, actor: Actor, listId: string) {
  try {
    return getList.execute(actor, listId);
  } catch (error) {
    if (error instanceof ShoppingListNotFound) return undefined;
    throw error;
  }
}

function listOf(context: AssistantContext, list: ShoppingList): Record<string, unknown> {
  return {
    id: list.id,
    name: list.name,
    ...(list.visibility === "private" ? { private: true } : {}),
    link: context.link(shoppingListPath(list.id)),
    ...context.writtenBy({ kind: "member", memberId: list.ownerId }),
  };
}

function itemOf({ id, name, quantity, unit, note }: ShoppingItem): Record<string, unknown> {
  return {
    id,
    name,
    quantity,
    ...(unit === null ? {} : { unit }),
    ...(note === null ? {} : { note }),
  };
}

function actorIn({ familyId, member }: AssistantContext): Actor {
  return { familyId, ...member };
}
