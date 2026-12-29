import { randomUUID } from "node:crypto";
import {
  changedIntegrationSession,
  needsLastUsedUpdate,
  newIntegrationSession,
  permissionOn,
  type Connection,
  type ConnectionChange,
} from "../domain/connection.ts";
import { ConnectionNotFound } from "../domain/errors.ts";
import type {
  AccountsAuditEvent,
  AuditOrigin,
  AuditRecorder,
  ConnectionReach,
} from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { ConnectionRepository } from "../ports/connection-repository.ts";
import type { ConnectionPlacesNotice } from "../ports/connection-places-notice.ts";
import type { SessionEndedNotifier } from "../ports/session-ended-notifier.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertAllowed, assertRecentSignIn, type Actor } from "./actor.ts";

/** An integration session with its token, which only this answer holds. */
export interface ConnectionWithToken {
  readonly connection: Connection;
  readonly token: string;
}

export interface ConnectionsDependencies {
  readonly connections: ConnectionRepository;
  readonly tokens: TokenGenerator;
  /** Told a connection's id when its token stops working, so its open sockets close. */
  readonly notifier: SessionEndedNotifier;
  /** Told of a connection that gained "Know which places members are at". */
  readonly connectionPlaces: ConnectionPlacesNotice;
  readonly transactions: TransactionRunner;
  readonly clock: Clock;
  readonly audit: AuditRecorder;
}

/**
 * An admin's management of the family's connections (docs/integrations/spec.md#settings--integrations),
 * each change with a recent sign-in and in the audit log.
 */
export class ManageConnections {
  readonly #dependencies: ConnectionsDependencies;

  constructor(dependencies: ConnectionsDependencies) {
    this.#dependencies = dependencies;
  }

  list(actor: Actor): readonly Connection[] {
    assertAllowed(actor, isAdmin);
    return this.#dependencies.connections.listActive(actor.familyId);
  }

  make(
    actor: Actor,
    { name, ...reach }: ConnectionChange & { readonly name: string },
    origin: AuditOrigin,
  ): ConnectionWithToken {
    const { connections, tokens, clock } = this.#dependencies;
    const made = this.#changing(actor, () => {
      const { familyId, memberId } = actor;
      const connection = newIntegrationSession(
        { id: randomUUID(), familyId, name, madeBy: memberId, createdAt: clock.now() },
        reach,
      );
      const token = tokens.newToken();
      connections.add(connection);
      this.#setToken(connection, token);
      this.#record(actor, connection, origin, {
        type: "connection.made",
        details: { ...namedIn(connection), reach: reachOf(connection) },
      });
      return { connection, token };
    });
    if (made.connection.abilities.knowWhoIsHome) this.#tellMayKnow(made.connection);
    return made;
  }

  /** Throws `ConnectionNotFound` for an assistant too, whose modules are its member's to change. */
  change(
    actor: Actor,
    connectionId: string,
    change: ConnectionChange,
    origin: AuditOrigin,
  ): Connection {
    const { changed, gainedWhoIsHome } = this.#changing(actor, () => {
      const before = this.#integrationSession(actor, connectionId);
      const after = changedIntegrationSession(before, change);
      const reach = { before: reachOf(before), after: reachOf(after) };
      if (JSON.stringify(reach.before) === JSON.stringify(reach.after)) {
        return { changed: before, gainedWhoIsHome: false };
      }
      this.#dependencies.connections.update(after);
      this.#record(actor, after, origin, {
        type: "connection.changed",
        details: { ...namedIn(after), ...reach },
      });
      return {
        changed: after,
        gainedWhoIsHome: after.abilities.knowWhoIsHome && !before.abilities.knowWhoIsHome,
      };
    });
    if (gainedWhoIsHome) this.#tellMayKnow(changed);
    return changed;
  }

  replaceToken(actor: Actor, connectionId: string, origin: AuditOrigin): ConnectionWithToken {
    const { tokens, notifier } = this.#dependencies;
    const replaced = this.#changing(actor, () => {
      const connection = this.#integrationSession(actor, connectionId);
      const token = tokens.newToken();
      this.#setToken(connection, token);
      this.#record(actor, connection, origin, {
        type: "connection.token-replaced",
        details: namedIn(connection),
      });
      return { connection, token };
    });
    notifier.sessionEnded(connectionId);
    return replaced;
  }

  /** Ends a connection of any kind for good. */
  end(actor: Actor, connectionId: string, origin: AuditOrigin): void {
    const { connections, clock, notifier } = this.#dependencies;
    this.#changing(actor, () => {
      const connection = connections.findActive(actor.familyId, connectionId);
      if (connection === undefined) throw new ConnectionNotFound();
      connections.end(actor.familyId, connectionId, clock.now());
      this.#record(actor, connection, origin, {
        type: "connection.ended",
        details: namedIn(connection),
      });
    });
    notifier.sessionEnded(connectionId);
  }

  #tellMayKnow({ familyId, id, name }: Connection): void {
    this.#dependencies.connectionPlaces.connectionMayKnow(familyId, { id, name });
  }

  #changing<Result>(actor: Actor, change: () => Result): Result {
    assertAllowed(actor, isAdmin);
    assertRecentSignIn(actor, this.#dependencies.clock.now());
    return this.#dependencies.transactions.run(change);
  }

  #integrationSession(actor: Actor, connectionId: string): Connection {
    const connection = this.#dependencies.connections.findActive(actor.familyId, connectionId);
    if (connection?.kind !== "integration-session") throw new ConnectionNotFound();
    return connection;
  }

  #setToken({ familyId, id }: Connection, token: string): void {
    const { connections, tokens, clock } = this.#dependencies;
    connections.replaceTokens(
      familyId,
      id,
      "integration-session",
      tokens.hashOf(token),
      clock.now(),
    );
  }

  #record(
    actor: Actor,
    connection: Connection,
    origin: AuditOrigin,
    event: AccountsAuditEvent,
  ): void {
    this.#dependencies.audit.record({
      ...event,
      actor: { kind: "member", memberId: actor.memberId },
      targetMemberId: connection.memberId,
      outcome: "succeeded",
      origin,
    });
  }
}

/** Finds the integration session a token opens, and marks it used. */
export class ResolveConnection {
  readonly #connections: ConnectionRepository;
  readonly #tokens: TokenGenerator;
  readonly #clock: Clock;

  constructor(dependencies: Pick<ConnectionsDependencies, "connections" | "tokens" | "clock">) {
    this.#connections = dependencies.connections;
    this.#tokens = dependencies.tokens;
    this.#clock = dependencies.clock;
  }

  /** Null for an unknown token, an ended connection's, and an assistant's, which opens only MCP. */
  execute(familyId: string, token: string): Connection | null {
    const connection = this.#connections.findByTokenHash(
      familyId,
      "integration-session",
      this.#tokens.hashOf(token),
    );
    if (connection === undefined) return null;
    const now = this.#clock.now();
    if (needsLastUsedUpdate(connection, now)) {
      this.#connections.updateLastUsed(familyId, connection.id, now);
    }
    return connection;
  }

  /** The integration session's permission on the module now: none once it has ended, never edit. */
  permissionNow(familyId: string, connectionId: string, moduleKey: string): "view" | "none" {
    const connection = this.#connections.findActive(familyId, connectionId);
    if (connection === undefined) return "none";
    return permissionOn(connection, moduleKey) === "none" ? "none" : "view";
  }

  /** Whether the integration session has the ability now: never once it has ended. */
  hasAbilityNow(
    familyId: string,
    connectionId: string,
    ability: keyof Connection["abilities"],
  ): boolean {
    return this.#connections.findActive(familyId, connectionId)?.abilities[ability] ?? false;
  }
}

/** What an integration session reads about itself. */
export class ReadThisConnection {
  readonly #connections: ConnectionRepository;

  constructor(connections: ConnectionRepository) {
    this.#connections = connections;
  }

  execute(familyId: string, connectionId: string): Connection {
    const connection = this.#connections.findActive(familyId, connectionId);
    if (connection === undefined) throw new ConnectionNotFound();
    return connection;
  }
}

const isAdmin = (actor: Actor): boolean => actor.isAdmin;

/** A connection as its audit entries name it. */
export function namedIn({ id, kind, name }: Connection) {
  return { connectionId: id, kind, name };
}

/** What a connection may reach, as its audit entries hold it. */
export function reachOf({
  kind,
  name,
  modules,
  abilities,
  outsideCalendars,
}: Connection): ConnectionReach {
  return {
    name,
    modules: modules
      .map(({ key, permission }) => ({ module: key, permission }))
      .toSorted((one, other) => one.module.localeCompare(other.module)),
    ...abilities,
    ...(kind === "assistant" ? { outsideCalendars } : {}),
  };
}
