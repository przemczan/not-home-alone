import type {
  ShoppingItem,
  ShoppingItemChanges,
  ShoppingList,
  ShoppingListDetails,
} from "@nothomealone/contracts";
import { newChangeId } from "./client-id.ts";
import type { NewItemFields, NewOutboxEntry } from "./outbox.ts";

/** The member `signedInAs()` of test-app.tsx signs in as. */
export const MEMBER_ID = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
export const OTHER_MEMBER_ID = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
export const LIST_ID = "5e0a7c3b-1d2e-4f5a-8b6c-7d8e9f0a1b2c";

/** When the tests' changes are made, unless one says otherwise. */
export const MADE_AT = "2026-12-13T10:00:00.000Z";

interface EntryBase {
  readonly changeId: string;
  readonly createdAt: string;
  readonly listId: string;
  readonly itemId: string;
  readonly itemName: string;
  readonly memberId: string;
}

/** What a test may set of any entry. */
export type EntryExtra = Partial<EntryBase>;

function base(itemId: string, itemName: string, extra: EntryExtra): EntryBase {
  const changeId = extra.changeId ?? newChangeId();
  return {
    changeId,
    createdAt: MADE_AT,
    listId: LIST_ID,
    itemId: itemId === "" ? changeId : itemId,
    itemName,
    memberId: MEMBER_ID,
    ...extra,
  };
}

/** An add, its item id the change's own id, as the outbox makes it. */
export function addEntry(fields: NewItemFields, extra: EntryExtra = {}): NewOutboxEntry {
  return { ...base("", fields.name, extra), kind: "add", fields };
}

export function tickEntry(
  itemId: string,
  kind: "tick" | "untick" = "tick",
  extra: EntryExtra = {},
): NewOutboxEntry {
  return { ...base(itemId, "Milk", extra), kind };
}

export function editEntry(
  itemId: string,
  fields: ShoppingItemChanges,
  extra: EntryExtra = {},
): NewOutboxEntry {
  return { ...base(itemId, "Milk", extra), kind: "edit", fields };
}

export function shoppingItem(overrides: Partial<ShoppingItem> = {}): ShoppingItem {
  return {
    id: crypto.randomUUID(),
    name: "Milk",
    quantity: 1,
    unit: null,
    category: "dairy",
    note: null,
    addedBy: OTHER_MEMBER_ID,
    addedAt: "2026-12-01T10:00:00.000Z",
    boughtBy: null,
    boughtAt: null,
    ...overrides,
  };
}

export function shoppingList(overrides: Partial<ShoppingList> = {}): ShoppingList {
  return {
    id: LIST_ID,
    name: "Groceries",
    ownerId: OTHER_MEMBER_ID,
    createdAt: "2026-11-01T10:00:00.000Z",
    openItemCount: 0,
    boughtItemCount: 0,
    private: false,
    archivedAt: null,
    pinned: false,
    ...overrides,
  };
}

/** A list with its items, its counts matching them. */
export function listDetails(items: readonly ShoppingItem[]): ShoppingListDetails {
  const openItemCount = items.filter((item) => item.boughtBy === null).length;
  return {
    list: shoppingList({ openItemCount, boughtItemCount: items.length - openItemCount }),
    items: [...items],
  };
}

/** Another tab of the page, on the same offline channel: what it tells, and what it heard. */
export function otherTab() {
  const channel = new BroadcastChannel("nha-offline");
  const heard: unknown[] = [];
  channel.addEventListener("message", (event: MessageEvent<unknown>) => {
    heard.push(event.data);
  });
  return {
    heard,
    tell(message: unknown): void {
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a BroadcastChannel has no target origin.
      channel.postMessage(message);
    },
    close(): void {
      channel.close();
    },
  };
}
