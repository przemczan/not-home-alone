/**
 * The page's IndexedDB for the offline shopping list (docs/live-updates/spec.md › Offline shopping
 * list): the offline copy of the member's queries, the outbox of changes made offline, and the
 * changes the server dropped. Every record carries the `memberId` it belongs to, so a device shared
 * by the family never shows or sends one member's records as another's.
 */

export const DATABASE_NAME = "nha-offline";
const DATABASE_VERSION = 1;

/** The object stores, by what they hold. */
export const stores = {
  /** The offline copy, one record per key (offline-copy.ts). */
  snapshots: "snapshots",
  /** Changes waiting to be sent; the auto-increment key keeps the order they were made in. */
  outbox: "outbox",
  /** Changes the server refused or that grew too old, until the member dismisses them. */
  dropped: "dropped",
} as const;

export type StoreName = (typeof stores)[keyof typeof stores];

/** Every store, for a transaction over all of them. */
export const allStores: readonly StoreName[] = Object.values(stores);

/** The index of the outbox and the dropped changes by member. */
export const MEMBER_INDEX = "memberId";

let opening: Promise<IDBDatabase> | undefined;

function createStores(database: IDBDatabase): void {
  database.createObjectStore(stores.snapshots, { keyPath: "key" });
  for (const name of [stores.outbox, stores.dropped]) {
    const store = database.createObjectStore(name, { keyPath: "key", autoIncrement: true });
    store.createIndex(MEMBER_INDEX, "memberId");
  }
}

/** Opens the database once per page; a failed open is tried again on the next call. */
export function openDatabase(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.addEventListener("upgradeneeded", () => {
      createStores(request.result);
    });
    request.addEventListener("success", () => {
      const database = request.result;
      // A newer version opened in another tab: let it upgrade, and open afresh next time.
      database.addEventListener("versionchange", () => {
        database.close();
        opening = undefined;
      });
      resolve(database);
    });
    request.addEventListener("error", () => {
      opening = undefined;
      reject(request.error ?? new Error("The offline database didn't open."));
    });
  });
  return opening;
}

/** Answers a request's result once it succeeds. */
export function settled<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.addEventListener("success", () => {
      resolve(request.result);
    });
    request.addEventListener("error", () => {
      reject(request.error ?? new Error("An offline database request failed."));
    });
  });
}

/** Resolves once every write of the transaction is stored. */
function committed(transaction: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    transaction.addEventListener("complete", () => {
      resolve();
    });
    const fail = () => {
      reject(transaction.error ?? new Error("An offline database transaction failed."));
    };
    transaction.addEventListener("error", fail);
    transaction.addEventListener("abort", fail);
  });
}

/**
 * Runs `work` in one transaction over `names` and answers what it answered once the transaction
 * committed, so a caller never reads its own write back too early.
 */
export async function inTransaction<T>(
  names: StoreName | readonly StoreName[],
  mode: IDBTransactionMode,
  work: (transaction: IDBTransaction) => Promise<T>,
): Promise<T> {
  const database = await openDatabase();
  const transaction = database.transaction(typeof names === "string" ? [names] : [...names], mode);
  const done = committed(transaction);
  const result = await work(transaction);
  await done;
  return result;
}

/** Every record of a member in the outbox or the dropped changes, in the order they were stored. */
export function memberRecords<T>(name: StoreName, memberId: string): Promise<T[]> {
  return inTransaction(name, "readonly", async (transaction): Promise<T[]> => {
    const store = transaction.objectStore(name);
    // Only this page writes these stores, always in the record's own shape.
    const records: T[] = await settled(
      store.index(MEMBER_INDEX).getAll(IDBKeyRange.only(memberId)),
    );
    return records;
  });
}

/** Deletes every record of the stores that belongs to someone other than `memberId`. */
export function deleteOtherMembers(memberId: string): Promise<void> {
  return inTransaction(allStores, "readwrite", async (transaction) => {
    await Promise.all(
      allStores.map(async (name) => {
        const store = transaction.objectStore(name);
        const records: { key: IDBValidKey; memberId: string }[] = await settled(store.getAll());
        await Promise.all(
          records
            .filter((record) => record.memberId !== memberId)
            .map((record) => settled(store.delete(record.key))),
        );
      }),
    );
  });
}

/** Empties every store. */
export function deleteEverything(): Promise<void> {
  return inTransaction(allStores, "readwrite", async (transaction) => {
    await Promise.all(allStores.map((name) => settled(transaction.objectStore(name).clear())));
  });
}
