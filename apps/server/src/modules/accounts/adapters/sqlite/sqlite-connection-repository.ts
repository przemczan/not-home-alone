import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { Connection } from "../../domain/connection.ts";
import type {
  ConnectionRepository,
  ConnectionTokenKind,
} from "../../ports/connection-repository.ts";
import { connectionModules, connections, connectionTokens } from "./schema.ts";

type ConnectionRow = typeof connections.$inferSelect;

export class SqliteConnectionRepository implements ConnectionRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  add(connection: Connection): void {
    const { modules: _modules, abilities, ...row } = connection;
    this.#db
      .insert(connections)
      .values({ ...row, ...abilities })
      .run();
    this.#insertModules(connection);
  }

  update(connection: Connection): void {
    const { familyId, id } = connection;
    this.#db
      .update(connections)
      .set({
        name: connection.name,
        outsideCalendars: connection.outsideCalendars,
        ...connection.abilities,
      })
      .where(isConnection(familyId, id))
      .run();
    this.#db
      .delete(connectionModules)
      .where(and(eq(connectionModules.familyId, familyId), eq(connectionModules.connectionId, id)))
      .run();
    this.#insertModules(connection);
  }

  findActive(familyId: string, connectionId: string): Connection | undefined {
    const row = this.#db
      .select()
      .from(connections)
      .where(and(isConnection(familyId, connectionId), isNull(connections.endedAt)))
      .get();
    return row === undefined ? undefined : this.#withModules(familyId, [row])[0];
  }

  findByTokenHash(
    familyId: string,
    kind: ConnectionTokenKind,
    tokenHash: Uint8Array,
  ): Connection | undefined {
    const token = this.#db
      .select({ connectionId: connectionTokens.connectionId })
      .from(connectionTokens)
      .where(
        and(
          eq(connectionTokens.familyId, familyId),
          eq(connectionTokens.kind, kind),
          eq(connectionTokens.tokenHash, Buffer.from(tokenHash)),
        ),
      )
      .get();
    return token === undefined ? undefined : this.findActive(familyId, token.connectionId);
  }

  listByIds(familyId: string, connectionIds: readonly string[]): readonly Connection[] {
    const rows = this.#db
      .select()
      .from(connections)
      .where(and(eq(connections.familyId, familyId), inArray(connections.id, [...connectionIds])))
      .all();
    return this.#withModules(familyId, rows);
  }

  listActive(familyId: string): readonly Connection[] {
    const rows = this.#db
      .select()
      .from(connections)
      .where(and(eq(connections.familyId, familyId), isNull(connections.endedAt)))
      .orderBy(asc(connections.createdAt), asc(connections.id))
      .all();
    return this.#withModules(familyId, rows);
  }

  listActiveAssistants(familyId: string, memberId: string): readonly Connection[] {
    const rows = this.#db
      .select()
      .from(connections)
      .where(
        and(
          eq(connections.familyId, familyId),
          eq(connections.kind, "assistant"),
          eq(connections.memberId, memberId),
          isNull(connections.endedAt),
        ),
      )
      .orderBy(asc(connections.createdAt), asc(connections.id))
      .all();
    return this.#withModules(familyId, rows);
  }

  updateLastUsed(familyId: string, connectionId: string, lastUsedAt: Date): void {
    this.#db
      .update(connections)
      .set({ lastUsedAt })
      .where(isConnection(familyId, connectionId))
      .run();
  }

  replaceTokens(
    familyId: string,
    connectionId: string,
    kind: ConnectionTokenKind,
    tokenHash: Uint8Array,
    createdAt: Date,
  ): void {
    this.#deleteTokens(familyId, connectionId);
    this.#db
      .insert(connectionTokens)
      .values({ familyId, connectionId, kind, tokenHash: Buffer.from(tokenHash), createdAt })
      .run();
  }

  end(familyId: string, connectionId: string, endedAt: Date): void {
    this.#deleteTokens(familyId, connectionId);
    this.#db.update(connections).set({ endedAt }).where(isConnection(familyId, connectionId)).run();
  }

  #deleteTokens(familyId: string, connectionId: string): void {
    this.#db
      .delete(connectionTokens)
      .where(
        and(
          eq(connectionTokens.familyId, familyId),
          eq(connectionTokens.connectionId, connectionId),
        ),
      )
      .run();
  }

  #insertModules({ familyId, id, modules }: Connection): void {
    if (modules.length === 0) return;
    this.#db
      .insert(connectionModules)
      .values(
        modules.map(({ key, permission }) => ({
          familyId,
          connectionId: id,
          moduleKey: key,
          permission,
        })),
      )
      .run();
  }

  #withModules(familyId: string, rows: readonly ConnectionRow[]): Connection[] {
    if (rows.length === 0) return [];
    const modules = this.#db
      .select()
      .from(connectionModules)
      .where(
        and(
          eq(connectionModules.familyId, familyId),
          inArray(
            connectionModules.connectionId,
            rows.map((row) => row.id),
          ),
        ),
      )
      .orderBy(asc(connectionModules.moduleKey))
      .all();
    const byConnection = Map.groupBy(modules, (module) => module.connectionId);
    return rows.map(({ sendNotifications, createTasks, knowWhoIsHome, ...row }) => ({
      ...row,
      modules: (byConnection.get(row.id) ?? []).map(({ moduleKey, permission }) => ({
        key: moduleKey,
        permission,
      })),
      abilities: { sendNotifications, createTasks, knowWhoIsHome },
    }));
  }
}

function isConnection(familyId: string, connectionId: string) {
  return and(eq(connections.familyId, familyId), eq(connections.id, connectionId));
}
