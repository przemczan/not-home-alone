import { useSyncExternalStore } from "react";
import { useSession } from "../session.ts";
import { listenToOtherTabs, tellOtherTabs } from "./channel.ts";
import { inTransaction, memberRecords, settled, stores } from "./database.ts";
import { MemberMirror } from "./member-mirror.ts";
import { outboxChanged, type OutboxEntry, type OutboxKind } from "./outbox.ts";

/**
 * A change from the outbox that was never applied: the server refused it (its item was deleted or
 * cleared meanwhile, its list became private to someone else or archived, or the member lost
 * edit), or it was older than the server remembers. The member sees "N offline changes couldn't be
 * applied", with the items, until they dismiss it.
 */
export interface DroppedChange {
  /** The store's key, given when stored. */
  readonly key?: number;
  readonly changeId: string;
  readonly kind: OutboxKind;
  readonly listId: string;
  readonly itemId: string;
  readonly itemName: string;
  readonly memberId: string;
  /** The problem type the server answered, or null when it was never sent for being too old. */
  readonly problemType: string | null;
  /** When it was dropped, as an ISO date-time. */
  readonly droppedAt: string;
}

function droppedChanges(memberId: string): Promise<DroppedChange[]> {
  return memberRecords<DroppedChange>(stores.dropped, memberId);
}

const mirror = new MemberMirror<DroppedChange>(droppedChanges);

async function droppedChanged(): Promise<void> {
  tellOtherTabs({ type: "dropped-changed" });
  await mirror.refresh();
}

/** Moves an outbox entry to the dropped changes, in one transaction so it is never in both. */
export async function dropFromOutbox(
  entry: OutboxEntry,
  problemType: string | null,
  droppedAt: Date,
): Promise<void> {
  const { key } = entry;
  if (key === undefined) throw new TypeError("Only a stored outbox entry can be dropped.");
  const dropped: DroppedChange = {
    changeId: entry.changeId,
    kind: entry.kind,
    listId: entry.listId,
    itemId: entry.itemId,
    itemName: entry.itemName,
    memberId: entry.memberId,
    problemType,
    droppedAt: droppedAt.toISOString(),
  };
  await inTransaction([stores.outbox, stores.dropped], "readwrite", async (transaction) => {
    await Promise.all([
      settled(transaction.objectStore(stores.outbox).delete(key)),
      settled(transaction.objectStore(stores.dropped).add(dropped)),
    ]);
  });
  await Promise.all([outboxChanged(), droppedChanged()]);
}

/** Forgets what this tab knows of the dropped changes, as once the stores were cleared. */
export function forgetDroppedMirror(): void {
  mirror.clear();
}

listenToOtherTabs((message) => {
  if (message.type === "dropped-changed") void mirror.refresh();
});

/**
 * Dismisses the notice: the dropped changes go for good. Every record in the store is the
 * signed-in member's, as another member's are deleted when someone else signs in (offline-copy.ts),
 * so the whole store is emptied.
 */
export async function dismissDroppedChanges(): Promise<void> {
  await inTransaction(stores.dropped, "readwrite", (transaction) =>
    settled(transaction.objectStore(stores.dropped).clear()),
  );
  await droppedChanged();
}

const NONE: readonly DroppedChange[] = [];

/** The signed-in member's dropped changes, oldest first, until they dismiss them. */
export function useDroppedChanges(): readonly DroppedChange[] {
  const session = useSession();
  const memberId = session.data?.signedIn === true ? session.data.member.id : undefined;
  return useSyncExternalStore(mirror.subscribe, () =>
    memberId === undefined ? NONE : mirror.current(memberId),
  );
}
