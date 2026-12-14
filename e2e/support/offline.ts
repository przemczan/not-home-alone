import { expect, type Page } from "@playwright/test";

/** The page's IndexedDB for the offline shopping list (apps/web/src/api/offline/database.ts). */
const DATABASE_NAME = "nha-offline";
const STORES = ["snapshots", "outbox", "dropped"] as const;

type OfflineStore = (typeof STORES)[number];

/** A store's records, read in the page: how many, and all of them as JSON text. */
interface StoreContents {
  readonly count: number;
  readonly json: string;
}

async function storeContents(page: Page): Promise<Record<OfflineStore, StoreContents>> {
  return page.evaluate(
    async ({ name, stores }) => {
      // oxlint-disable-next-line unicorn/consistent-function-scoping -- page.evaluate sends this function alone.
      function settled<T>(request: IDBRequest<T>): Promise<T> {
        return new Promise<T>((resolve, reject) => {
          request.addEventListener("success", () => {
            resolve(request.result);
          });
          request.addEventListener("error", () => {
            reject(request.error ?? new Error("An offline database request failed."));
          });
        });
      }

      const database = await settled(indexedDB.open(name));
      try {
        const read = async (store: string) => {
          if (!database.objectStoreNames.contains(store)) return { count: 0, json: "[]" };
          const records = await settled(
            database.transaction(store, "readonly").objectStore(store).getAll(),
          );
          return { count: records.length, json: JSON.stringify(records) };
        };
        const [snapshots, outbox, dropped] = await Promise.all(stores.map(read));
        const empty = { count: 0, json: "[]" };
        return {
          snapshots: snapshots ?? empty,
          outbox: outbox ?? empty,
          dropped: dropped ?? empty,
        };
      } finally {
        database.close();
      }
    },
    { name: DATABASE_NAME, stores: STORES },
  );
}

/**
 * Waits until the offline copy holds every text given, such as a list's items: it is saved shortly
 * after the queries it keeps are answered, so going offline sooner would leave them out.
 */
export async function expectInOfflineCopy(page: Page, texts: readonly string[]): Promise<void> {
  await expect
    .poll(async () => {
      const { snapshots } = await storeContents(page);
      return texts.filter((text) => !snapshots.json.includes(JSON.stringify(text).slice(1, -1)));
    }, "texts missing from the offline copy")
    .toEqual([]);
}

/** Waits until the offline copy, the outbox and the dropped changes are all empty. */
export async function expectOfflineDataCleared(page: Page): Promise<void> {
  await expect
    .poll(async () => {
      const contents = await storeContents(page);
      return {
        snapshots: contents.snapshots.count,
        outbox: contents.outbox.count,
        dropped: contents.dropped.count,
      };
    }, "records left in the offline stores")
    .toEqual({ snapshots: 0, outbox: 0, dropped: 0 });
}
