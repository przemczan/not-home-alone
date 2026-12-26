import { and, eq, gt, isNotNull, isNull, lte, notExists, or } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import {
  DEFAULT_ASSISTANT_SETTINGS,
  type AssistantSettings,
} from "../../domain/assistant-settings.ts";
import type {
  AssistantClient,
  AssistantCode,
  AssistantToken,
  AssistantTokenKind,
} from "../../domain/assistant-sign-in.ts";
import type {
  AssistantClientRepository,
  AssistantCodeRepository,
  AssistantSettingsRepository,
  AssistantTokenRepository,
} from "../../ports/assistant-repositories.ts";
import {
  assistantSettings,
  connections,
  connectionTokens,
  oauthClients,
  oauthCodes,
} from "./schema.ts";

export class SqliteAssistantClientRepository implements AssistantClientRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  save(client: AssistantClient): void {
    const { name, redirectUris } = client;
    this.#db
      .insert(oauthClients)
      .values(client)
      .onConflictDoUpdate({ target: oauthClients.id, set: { name, redirectUris } })
      .run();
  }

  find(familyId: string, clientId: string): AssistantClient | undefined {
    return this.#db.select().from(oauthClients).where(isClient(familyId, clientId)).get();
  }

  updateLastUsed(familyId: string, clientId: string, lastUsedAt: Date): void {
    this.#db.update(oauthClients).set({ lastUsedAt }).where(isClient(familyId, clientId)).run();
  }

  removeStale(
    familyId: string,
    { unusedBefore, leftBefore }: { readonly unusedBefore: Date; readonly leftBefore: Date },
  ): number {
    const activeConnection = this.#db
      .select({ id: connections.id })
      .from(connections)
      .where(and(eq(connections.clientId, oauthClients.id), isNull(connections.endedAt)));
    return this.#db
      .delete(oauthClients)
      .where(
        and(
          eq(oauthClients.familyId, familyId),
          or(
            and(isNull(oauthClients.lastUsedAt), lte(oauthClients.createdAt, unusedBefore)),
            and(lte(oauthClients.lastUsedAt, leftBefore), notExists(activeConnection)),
          ),
        ),
      )
      .run().changes;
  }
}

export class SqliteAssistantCodeRepository implements AssistantCodeRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  add(code: AssistantCode): void {
    this.#db
      .insert(oauthCodes)
      .values({ ...code, codeHash: Buffer.from(code.codeHash) })
      .run();
  }

  findByCodeHash(familyId: string, codeHash: Uint8Array): AssistantCode | undefined {
    return this.#db
      .select()
      .from(oauthCodes)
      .where(and(eq(oauthCodes.familyId, familyId), eq(oauthCodes.codeHash, Buffer.from(codeHash))))
      .get();
  }

  use(familyId: string, codeId: string, now: Date): boolean {
    // One statement decides, so two uses of the same code can't both pass.
    const result = this.#db
      .update(oauthCodes)
      .set({ usedAt: now })
      .where(
        and(
          eq(oauthCodes.familyId, familyId),
          eq(oauthCodes.id, codeId),
          isNull(oauthCodes.usedAt),
          gt(oauthCodes.expiresAt, now),
        ),
      )
      .run();
    return result.changes === 1;
  }

  setConnection(familyId: string, codeId: string, connectionId: string): void {
    this.#db
      .update(oauthCodes)
      .set({ connectionId })
      .where(and(eq(oauthCodes.familyId, familyId), eq(oauthCodes.id, codeId)))
      .run();
  }

  removeUnused(familyId: string, memberId?: string): void {
    this.#db
      .delete(oauthCodes)
      .where(
        and(
          eq(oauthCodes.familyId, familyId),
          isNull(oauthCodes.usedAt),
          memberId === undefined ? undefined : eq(oauthCodes.memberId, memberId),
        ),
      )
      .run();
  }

  removeExpired(familyId: string, before: Date): number {
    return this.#db
      .delete(oauthCodes)
      .where(and(eq(oauthCodes.familyId, familyId), lte(oauthCodes.expiresAt, before)))
      .run().changes;
  }
}

export class SqliteAssistantTokenRepository implements AssistantTokenRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  add(token: AssistantToken): void {
    this.#db
      .insert(connectionTokens)
      .values({ ...token, tokenHash: Buffer.from(token.tokenHash) })
      .run();
  }

  find(
    familyId: string,
    kind: AssistantTokenKind,
    tokenHash: Uint8Array,
  ): AssistantToken | undefined {
    const row = this.#db
      .select()
      .from(connectionTokens)
      .where(
        and(
          eq(connectionTokens.familyId, familyId),
          eq(connectionTokens.kind, kind),
          eq(connectionTokens.tokenHash, Buffer.from(tokenHash)),
        ),
      )
      .get();
    // An assistant's token always has an end; one without would never stop working.
    if (row === undefined || row.expiresAt === null) return undefined;
    return { ...row, kind, expiresAt: row.expiresAt };
  }

  replaceRefreshTokens(familyId: string, connectionId: string, now: Date): void {
    this.#db
      .update(connectionTokens)
      .set({ replacedAt: now })
      .where(
        and(
          eq(connectionTokens.familyId, familyId),
          eq(connectionTokens.connectionId, connectionId),
          eq(connectionTokens.kind, "assistant-refresh"),
          isNull(connectionTokens.replacedAt),
        ),
      )
      .run();
  }

  hasAny(familyId: string, connectionId: string): boolean {
    const token = this.#db
      .select({ connectionId: connectionTokens.connectionId })
      .from(connectionTokens)
      .where(
        and(
          eq(connectionTokens.familyId, familyId),
          eq(connectionTokens.connectionId, connectionId),
        ),
      )
      .get();
    return token !== undefined;
  }

  removeExpired(familyId: string, now: Date): number {
    return this.#db
      .delete(connectionTokens)
      .where(
        and(
          eq(connectionTokens.familyId, familyId),
          isNotNull(connectionTokens.expiresAt),
          lte(connectionTokens.expiresAt, now),
        ),
      )
      .run().changes;
  }
}

export class SqliteAssistantSettingsRepository implements AssistantSettingsRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  current(familyId: string): AssistantSettings {
    const row = this.#db
      .select({ allowed: assistantSettings.allowed, modules: assistantSettings.modules })
      .from(assistantSettings)
      .where(eq(assistantSettings.familyId, familyId))
      .get();
    return row ?? DEFAULT_ASSISTANT_SETTINGS;
  }

  change(
    familyId: string,
    { allowed, modules }: AssistantSettings,
    changed: { readonly by: string; readonly at: Date },
  ): void {
    const values = { allowed, modules, changedAt: changed.at, changedBy: changed.by };
    this.#db
      .insert(assistantSettings)
      .values({ familyId, ...values })
      .onConflictDoUpdate({ target: assistantSettings.familyId, set: values })
      .run();
  }
}

function isClient(familyId: string, clientId: string) {
  return and(eq(oauthClients.familyId, familyId), eq(oauthClients.id, clientId));
}
