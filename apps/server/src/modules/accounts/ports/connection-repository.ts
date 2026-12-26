import type { Connection } from "../domain/connection.ts";

/**
 * What a connection's token is for: only an `integration-session` one opens the REST API and the
 * live events; an assistant's open the MCP server alone.
 */
export type ConnectionTokenKind = "integration-session" | "assistant-access" | "assistant-refresh";

export interface ConnectionRepository {
  add(connection: Connection): void;
  /** Saves the connection's name, modules, abilities and whether it reads outside calendars. */
  update(connection: Connection): void;
  /** The connection unless it has ended. */
  findActive(familyId: string, connectionId: string): Connection | undefined;
  /** The connection a token of this kind opens, unless it has ended. */
  findByTokenHash(
    familyId: string,
    kind: ConnectionTokenKind,
    tokenHash: Uint8Array,
  ): Connection | undefined;
  /** The connections of these ids, ended ones too, in no particular order. */
  listByIds(familyId: string, connectionIds: readonly string[]): readonly Connection[];
  /** The connections that haven't ended, oldest made first. */
  listActive(familyId: string): readonly Connection[];
  /** The member's assistants that haven't ended, oldest made first. */
  listActiveAssistants(familyId: string, memberId: string): readonly Connection[];
  updateLastUsed(familyId: string, connectionId: string, lastUsedAt: Date): void;
  /** Gives the connection this token in place of every one it has; only the hash is kept. */
  replaceTokens(
    familyId: string,
    connectionId: string,
    kind: ConnectionTokenKind,
    tokenHash: Uint8Array,
    createdAt: Date,
  ): void;
  /** Marks the connection ended and deletes its tokens; its row stays, for its name. */
  end(familyId: string, connectionId: string, endedAt: Date): void;
}
