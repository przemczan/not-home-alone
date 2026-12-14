import type { ShoppingItemChanges, shoppingListRoutes } from "@nothomealone/contracts";
import { useSyncExternalStore } from "react";
import type { RouteInput } from "../client.ts";
import { useSession } from "../session.ts";
import { listenToOtherTabs, tellOtherTabs } from "./channel.ts";
import { inTransaction, memberRecords, settled, stores } from "./database.ts";
import { MemberMirror } from "./member-mirror.ts";

/** A new item's fields as the add route takes them, its id aside: the entry's `itemId` is that. */
export type NewItemFields = Omit<
  RouteInput<typeof shoppingListRoutes.addShoppingItem>["body"],
  "id"
>;

interface OutboxEntryBase {
  /** The store's key, given when stored; it keeps the order the changes were made in. */
  readonly key?: number;
  /** Made on the device (client-id.ts); sent as the `Idempotency-Key` of a tick, untick or edit. */
  readonly changeId: string;
  /** When the member made the change, on this device's clock, as an ISO date-time. */
  readonly createdAt: string;
  readonly listId: string;
  /**
   * The item changed. For an add it is the new item's id, made on the device and equal to the
   * `changeId`: the server knows a repeated add by the item's id, so one uuid does for both.
   */
  readonly itemId: string;
  /** The item's name when the change was made, for the notice if the change is dropped. */
  readonly itemName: string;
  /** The member who made the change; only their own entries are shown and sent. */
  readonly memberId: string;
}

/** A change made offline, waiting in the outbox (docs/live-updates/spec.md › Offline shopping list). */
export type OutboxEntry =
  | (OutboxEntryBase & { readonly kind: "add"; readonly fields: NewItemFields })
  | (OutboxEntryBase & { readonly kind: "tick" | "untick" })
  | (OutboxEntryBase & { readonly kind: "edit"; readonly fields: ShoppingItemChanges });

export type OutboxKind = OutboxEntry["kind"];

/** An entry as it is put in the outbox, before the store gives it its key. */
export type NewOutboxEntry = WithoutKey<OutboxEntry>;

/** Omits the key from each kind of entry on its own, so the kinds stay apart. */
type WithoutKey<Entry> = Entry extends OutboxEntry ? Omit<Entry, "key"> : never;

/** A member's entries, oldest first. */
export function outboxEntries(memberId: string): Promise<OutboxEntry[]> {
  return memberRecords<OutboxEntry>(stores.outbox, memberId);
}

const mirror = new MemberMirror<OutboxEntry>(outboxEntries);
const addedListeners = new Set<() => void>();

/** Reads the outbox again here and has the other tabs do the same, after any write to it. */
export async function outboxChanged(): Promise<void> {
  tellOtherTabs({ type: "outbox-changed" });
  await mirror.refresh();
}

/** Puts a change at the end of the outbox; the screens showing it and the sender learn of it. */
export async function addToOutbox(entry: NewOutboxEntry): Promise<void> {
  await inTransaction(stores.outbox, "readwrite", (transaction) =>
    settled(transaction.objectStore(stores.outbox).add(entry)),
  );
  await outboxChanged();
  for (const listener of addedListeners) listener();
}

/** Takes an entry out once the server answered it, or once it moved to the dropped changes. */
export async function removeFromOutbox(key: number): Promise<void> {
  await inTransaction(stores.outbox, "readwrite", (transaction) =>
    settled(transaction.objectStore(stores.outbox).delete(key)),
  );
  await outboxChanged();
}

/**
 * Listens to every change put in the outbox in this tab, as the sender does to send it at once;
 * answers the function that stops listening. It lives here, not in the sender, so the outbox needs
 * nothing of the sender.
 */
export function onAddedToOutbox(listener: () => void): () => void {
  addedListeners.add(listener);
  return () => {
    addedListeners.delete(listener);
  };
}

/** Forgets what this tab knows of the outbox, as once the stores were cleared. */
export function forgetOutboxMirror(): void {
  mirror.clear();
}

listenToOtherTabs((message) => {
  if (message.type === "outbox-changed") void mirror.refresh();
});

const NO_ENTRIES: readonly OutboxEntry[] = [];

/** The signed-in member's waiting changes, oldest first, kept up to date across the page's tabs. */
export function useOutboxEntries(): readonly OutboxEntry[] {
  const session = useSession();
  const memberId = session.data?.signedIn === true ? session.data.member.id : undefined;
  return useSyncExternalStore(mirror.subscribe, () =>
    memberId === undefined ? NO_ENTRIES : mirror.current(memberId),
  );
}

/** How many changes of the signed-in member wait to be sent. */
export function useOutboxCount(): number {
  return useOutboxEntries().length;
}
