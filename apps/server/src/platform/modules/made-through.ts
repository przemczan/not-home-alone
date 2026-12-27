import { AsyncLocalStorage } from "node:async_hooks";
import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "../database/open.ts";
import { madeThrough } from "../database/schema.ts";
import type {
  ItemMadeThrough,
  ItemsMadeThrough,
  ModuleMadeThrough,
  ThroughConnection,
} from "./module-definition.ts";

export interface MadeThroughDependencies {
  readonly db: Db;
  readonly familyId: string;
  /** Connections by their ids, ended ones too, as an item keeps the name of the one it came through. */
  readonly connections: (
    connectionIds: readonly string[],
  ) => ReadonlyMap<string, ThroughConnection>;
}

/**
 * Which connection each item was added and last changed through
 * (docs/integrations/spec.md#what-an-item-was-made-through). Whoever serves a connection runs its
 * work in {@link MadeThroughRecord.during}; the modules' repositories say what they write and never
 * learn who for, so no write can go unrecorded.
 */
export class MadeThroughRecord implements ModuleMadeThrough {
  readonly #dependencies: MadeThroughDependencies;
  readonly #connectionNow = new AsyncLocalStorage<string>();

  constructor(dependencies: MadeThroughDependencies) {
    this.#dependencies = dependencies;
  }

  /** Runs the work a connection asked for: every item written meanwhile is made through it. */
  during<Result>(connectionId: string, work: () => Result): Result {
    return this.#connectionNow.run(connectionId, work);
  }

  of(moduleKey: string): ItemsMadeThrough {
    return {
      added: (itemId) => {
        const connectionId = this.#connectionNow.getStore();
        if (connectionId !== undefined) this.#insert(moduleKey, itemId, connectionId);
      },
      continued: (itemId, fromItemId) => {
        const addedThrough = this.#addedThrough(moduleKey, fromItemId);
        if (addedThrough !== null) this.#insert(moduleKey, itemId, addedThrough);
      },
      changed: (itemId) => {
        const connectionId = this.#connectionNow.getStore();
        if (connectionId === undefined) this.#clearChanged(moduleKey, itemId);
        else this.#setChanged(moduleKey, itemId, connectionId);
      },
      removed: (itemIds) => {
        if (itemIds.length === 0) return;
        this.#dependencies.db.delete(madeThrough).where(this.#items(moduleKey, itemIds)).run();
      },
      of: (itemIds) => this.#read(moduleKey, itemIds),
    };
  }

  /** Forgets every item of a module whose data is deleted, in the deletion's transaction. */
  deleteForModule(tx: Db, familyId: string, moduleKey: string): void {
    tx.delete(madeThrough)
      .where(and(eq(madeThrough.familyId, familyId), eq(madeThrough.moduleKey, moduleKey)))
      .run();
  }

  #insert(moduleKey: string, itemId: string, addedThrough: string): void {
    const { db, familyId } = this.#dependencies;
    db.insert(madeThrough).values({ familyId, moduleKey, itemId, addedThrough }).run();
  }

  #addedThrough(moduleKey: string, itemId: string): string | null {
    const row = this.#dependencies.db
      .select({ addedThrough: madeThrough.addedThrough })
      .from(madeThrough)
      .where(this.#items(moduleKey, [itemId]))
      .get();
    return row?.addedThrough ?? null;
  }

  #setChanged(moduleKey: string, itemId: string, changedThrough: string): void {
    const { db, familyId } = this.#dependencies;
    db.insert(madeThrough)
      .values({ familyId, moduleKey, itemId, changedThrough })
      .onConflictDoUpdate({
        target: [madeThrough.familyId, madeThrough.moduleKey, madeThrough.itemId],
        set: { changedThrough },
      })
      .run();
  }

  #clearChanged(moduleKey: string, itemId: string): void {
    this.#dependencies.db
      .update(madeThrough)
      .set({ changedThrough: null })
      .where(this.#items(moduleKey, [itemId]))
      .run();
  }

  #read(moduleKey: string, itemIds: readonly string[]): ReadonlyMap<string, ItemMadeThrough> {
    if (itemIds.length === 0) return new Map();
    const rows = this.#dependencies.db
      .select()
      .from(madeThrough)
      .where(this.#items(moduleKey, itemIds))
      .all();
    if (rows.length === 0) return new Map();
    const connections = this.#dependencies.connections([
      ...new Set(rows.flatMap((row) => [row.addedThrough, row.changedThrough]).filter(isSet)),
    ]);
    return new Map(
      rows.map((row) => {
        const addedThrough = connections.get(row.addedThrough ?? "");
        const changedThrough = connections.get(row.changedThrough ?? "");
        return [
          row.itemId,
          {
            ...(addedThrough === undefined ? {} : { addedThrough }),
            ...(changedThrough === undefined ? {} : { changedThrough }),
          },
        ];
      }),
    );
  }

  #items(moduleKey: string, itemIds: readonly string[]) {
    return and(
      eq(madeThrough.familyId, this.#dependencies.familyId),
      eq(madeThrough.moduleKey, moduleKey),
      inArray(madeThrough.itemId, [...itemIds]),
    );
  }
}

function isSet(connectionId: string | null): connectionId is string {
  return connectionId !== null;
}
