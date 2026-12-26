import { randomUUID } from "node:crypto";
import { verifierMatches } from "../domain/app-sign-in-code.ts";
import {
  ACCESS_TOKEN_LIFETIME_MS,
  ASSISTANT_CODE_KEPT_MS,
  assistantTokenState,
  LEFT_CLIENT_KEPT_MS,
  REFRESH_TOKEN_LIFETIME_MS,
  UNUSED_CLIENT_KEPT_MS,
  type AssistantClient,
  type AssistantCode,
  type AssistantTokenKind,
} from "../domain/assistant-sign-in.ts";
import {
  needsLastUsedUpdate,
  type Connection,
  type ConnectionPermission,
} from "../domain/connection.ts";
import { AssistantTokenRefused, type AssistantTokenRefusal } from "../domain/errors.ts";
import type { Member, Role } from "../domain/member.ts";
import type { AssistantConnectedNotice } from "../ports/assistant-connected-notice.ts";
import type {
  AssistantClientRepository,
  AssistantCodeRepository,
  AssistantSettingsRepository,
  AssistantTokenRepository,
} from "../ports/assistant-repositories.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { ConnectionRepository } from "../ports/connection-repository.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { AssistantEnder } from "./assistant-ender.ts";
import type { AssistantOffers } from "./assistant-offers.ts";
import { mcpAddress } from "./assistant-sign-in.ts";
import { reachFields } from "./assistants.ts";
import { namedIn, reachOf } from "./connections.ts";

/** An app's tokens, which only this answer holds. */
export interface IssuedAssistantTokens {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly expiresInSeconds: number;
}

/** An app's swap of the code sent to its way back. */
export interface AssistantCodeSwap {
  readonly clientId: string;
  readonly code: string;
  readonly codeVerifier: string;
  readonly redirectUri: string;
  readonly resource?: string | undefined;
}

export interface AssistantRefresh {
  readonly clientId: string;
  readonly refreshToken: string;
  readonly resource?: string | undefined;
}

export interface AssistantTokensDependencies {
  readonly clients: AssistantClientRepository;
  readonly codes: AssistantCodeRepository;
  readonly assistantTokens: AssistantTokenRepository;
  readonly settings: Pick<AssistantSettingsRepository, "current">;
  readonly connections: ConnectionRepository;
  readonly members: Pick<MemberRepository, "findById">;
  readonly ender: AssistantEnder;
  readonly tokens: TokenGenerator;
  readonly transactions: TransactionRunner;
  readonly clock: Clock;
  readonly audit: AuditRecorder;
  readonly notice: AssistantConnectedNotice;
  readonly origin: string;
}

/**
 * The tokens an app acts with (docs/integrations/assistants.md#signing-in). A code or a refresh
 * token used again may have leaked, so its connection ends; another app's try changes nothing.
 */
export class AssistantTokens {
  readonly #dependencies: AssistantTokensDependencies;

  constructor(dependencies: AssistantTokensDependencies) {
    this.#dependencies = dependencies;
  }

  /** Whether an app has this id, so its own limit counts. */
  isKnownClient(familyId: string, clientId: string): boolean {
    return this.#dependencies.clients.find(familyId, clientId) !== undefined;
  }

  /** Connects the assistant; throws `AssistantTokenRefused`. */
  swapCode(familyId: string, swap: AssistantCodeSwap, origin: AuditOrigin): IssuedAssistantTokens {
    this.#assertResource(swap.resource);
    const { transactions, notice } = this.#dependencies;
    // A refusal is an answer, not a throw, inside the transaction: ending what leaked must be kept.
    const outcome = transactions.run(() => this.#connect(familyId, swap, origin));
    if (typeof outcome === "string") throw new AssistantTokenRefused(outcome);
    notice.assistantConnected(outcome.connected);
    return outcome.issued;
  }

  /** Replaces a refresh token and answers a new pair; throws `AssistantTokenRefused`. */
  refresh(familyId: string, refresh: AssistantRefresh, origin: AuditOrigin): IssuedAssistantTokens {
    this.#assertResource(refresh.resource);
    const outcome = this.#dependencies.transactions.run(() =>
      this.#replace(familyId, refresh, origin),
    );
    if (typeof outcome === "string") throw new AssistantTokenRefused(outcome);
    return outcome;
  }

  /** Ends the connection of either of the app's tokens; an unknown one or another app's, nothing. */
  revoke(
    familyId: string,
    { clientId, token }: { readonly clientId: string; readonly token: string },
    origin: AuditOrigin,
  ): void {
    const { transactions, connections, tokens, ender } = this.#dependencies;
    const tokenHash = tokens.hashOf(token);
    transactions.run(() => {
      const connection =
        connections.findByTokenHash(familyId, "assistant-refresh", tokenHash) ??
        connections.findByTokenHash(familyId, "assistant-access", tokenHash);
      if (connection === undefined || connection.clientId !== clientId) return;
      const { memberId } = connection;
      ender.end(connection, {
        // The app acts for its member, who disconnected it there.
        actor: memberId === null ? { kind: "anonymous" } : { kind: "member", memberId },
        origin,
      });
    });
  }

  #assertResource(resource: string | undefined): void {
    if (resource !== undefined && resource !== mcpAddress(this.#dependencies.origin)) {
      throw new AssistantTokenRefused("invalid_target");
    }
  }

  #connect(
    familyId: string,
    swap: AssistantCodeSwap,
    origin: AuditOrigin,
  ):
    | AssistantTokenRefusal
    | {
        readonly issued: IssuedAssistantTokens;
        readonly connected: { readonly memberId: string; readonly name: string };
      } {
    const { clients, codes, connections, tokens, clock, audit } = this.#dependencies;
    const client = clients.find(familyId, swap.clientId);
    if (client === undefined) return "invalid_client";
    const code = codes.findByCodeHash(familyId, tokens.hashOf(swap.code));
    // Before the reuse check, so another app that holds the code can't end the connection.
    if (code === undefined || code.clientId !== client.id) return "invalid_grant";
    if (code.usedAt !== null) {
      this.#endConnectionOf(code, origin);
      return "invalid_grant";
    }
    const now = clock.now();
    const member = this.#holder(familyId, code.memberId);
    const valid =
      member !== undefined &&
      code.redirectUri === swap.redirectUri &&
      verifierMatches(code.codeChallenge, swap.codeVerifier);
    if (!valid || !codes.use(familyId, code.id, now)) return "invalid_grant";
    const connection = newAssistant(client, code, now);
    connections.add(connection);
    codes.setConnection(familyId, code.id, connection.id);
    audit.record({
      type: "connection.made",
      details: { ...namedIn(connection), reach: reachOf(connection) },
      actor: { kind: "member", memberId: member.id },
      targetMemberId: member.id,
      outcome: "succeeded",
      origin,
    });
    return {
      issued: this.#issue(connection, client, now),
      connected: { memberId: member.id, name: connection.name },
    };
  }

  #endConnectionOf(code: AssistantCode, origin: AuditOrigin): void {
    if (code.connectionId === null) return;
    const { connections, ender } = this.#dependencies;
    const connection = connections.findActive(code.familyId, code.connectionId);
    if (connection !== undefined) ender.end(connection, { actor: { kind: "anonymous" }, origin });
  }

  #replace(
    familyId: string,
    refresh: AssistantRefresh,
    origin: AuditOrigin,
  ): AssistantTokenRefusal | IssuedAssistantTokens {
    const { clients, assistantTokens, connections, tokens, ender, clock } = this.#dependencies;
    const client = clients.find(familyId, refresh.clientId);
    if (client === undefined) return "invalid_client";
    const tokenHash = tokens.hashOf(refresh.refreshToken);
    const token = assistantTokens.find(familyId, "assistant-refresh", tokenHash);
    if (token === undefined) return "invalid_grant";
    const connection = connections.findActive(familyId, token.connectionId);
    if (connection === undefined || connection.clientId !== client.id) return "invalid_grant";
    const now = clock.now();
    const state = assistantTokenState(token, now);
    if (state === "reused") ender.end(connection, { actor: { kind: "anonymous" }, origin });
    if (state !== "usable") return "invalid_grant";
    if (connection.memberId === null) return "invalid_grant";
    if (this.#holder(familyId, connection.memberId) === undefined) return "invalid_grant";
    assistantTokens.replaceRefreshTokens(familyId, connection.id, now);
    return this.#issue(connection, client, now);
  }

  /** The member, if they may have an assistant now. */
  #holder(familyId: string, memberId: string): Member | undefined {
    const { members, settings } = this.#dependencies;
    return settings.current(familyId).allowed
      ? activeParent(members, familyId, memberId)
      : undefined;
  }

  #issue(connection: Connection, client: AssistantClient, now: Date): IssuedAssistantTokens {
    this.#dependencies.clients.updateLastUsed(connection.familyId, client.id, now);
    return {
      accessToken: this.#newToken(connection, "assistant-access", ACCESS_TOKEN_LIFETIME_MS, now),
      refreshToken: this.#newToken(connection, "assistant-refresh", REFRESH_TOKEN_LIFETIME_MS, now),
      expiresInSeconds: ACCESS_TOKEN_LIFETIME_MS / 1000,
    };
  }

  #newToken(
    { familyId, id: connectionId }: Connection,
    kind: AssistantTokenKind,
    lifetimeMs: number,
    now: Date,
  ): string {
    const { tokens, assistantTokens } = this.#dependencies;
    const token = tokens.newToken();
    assistantTokens.add({
      familyId,
      connectionId,
      kind,
      tokenHash: tokens.hashOf(token),
      createdAt: now,
      expiresAt: new Date(now.getTime() + lifetimeMs),
      replacedAt: null,
    });
    return token;
  }
}

function newAssistant(client: AssistantClient, code: AssistantCode, now: Date): Connection {
  return {
    id: randomUUID(),
    familyId: code.familyId,
    kind: "assistant",
    name: client.name,
    madeBy: code.memberId,
    memberId: code.memberId,
    createdAt: now,
    lastUsedAt: null,
    endedAt: null,
    ...reachFields(code),
    abilities: { sendNotifications: false, createTasks: false, knowWhoIsHome: false },
    clientId: client.id,
  };
}

/** Disabling or removing a member ends their assistants already; this covers a request that raced it. */
function activeParent(
  members: Pick<MemberRepository, "findById">,
  familyId: string,
  memberId: string,
): Member | undefined {
  const member = members.findById(familyId, memberId);
  const active =
    member?.role === "parent" && member.disabledAt === null && member.removedAt === null;
  return active ? member : undefined;
}

/** An assistant at a call, acting as its member. */
export interface ResolvedAssistant {
  readonly connectionId: string;
  readonly familyId: string;
  readonly memberId: string;
  readonly role: Role;
  readonly outsideCalendars: boolean;
  permissionFor(moduleKey: string): ConnectionPermission;
}

/** Finds the assistant an access token opens the MCP server for, and marks it used. */
export class ResolveAssistant {
  readonly #dependencies: Pick<
    AssistantTokensDependencies,
    "assistantTokens" | "connections" | "members" | "tokens" | "clock"
  > & { readonly offers: AssistantOffers };

  constructor(
    dependencies: Pick<
      AssistantTokensDependencies,
      "assistantTokens" | "connections" | "members" | "tokens" | "clock"
    > & { readonly offers: AssistantOffers },
  ) {
    this.#dependencies = dependencies;
  }

  /** Null for an unknown or expired token, an ended connection's, and any other kind's. */
  execute(familyId: string, accessToken: string): ResolvedAssistant | null {
    const { assistantTokens, connections, members, tokens, offers, clock } = this.#dependencies;
    const tokenHash = tokens.hashOf(accessToken);
    const token = assistantTokens.find(familyId, "assistant-access", tokenHash);
    const now = clock.now();
    if (token === undefined || assistantTokenState(token, now) !== "usable") return null;
    const connection = connections.findActive(familyId, token.connectionId);
    if (connection === undefined || connection.memberId === null) return null;
    const member = activeParent(members, familyId, connection.memberId);
    if (member === undefined) return null;
    if (needsLastUsedUpdate(connection, now)) {
      connections.updateLastUsed(familyId, connection.id, now);
    }
    const holder = { familyId, memberId: member.id, role: member.role };
    return {
      ...holder,
      connectionId: connection.id,
      outsideCalendars: connection.outsideCalendars,
      permissionFor: (moduleKey) => offers.permissionFor(holder, connection, moduleKey),
    };
  }
}

/**
 * Sweeps expired codes and tokens, assistants left with no token, as after 90 days without use, and
 * apps no one uses. As with sessions, such an end isn't audited: no request is behind it.
 */
export class RemoveEndedAssistants {
  readonly #dependencies: Pick<
    AssistantTokensDependencies,
    "clients" | "codes" | "assistantTokens" | "connections" | "transactions" | "clock"
  >;

  constructor(
    dependencies: Pick<
      AssistantTokensDependencies,
      "clients" | "codes" | "assistantTokens" | "connections" | "transactions" | "clock"
    >,
  ) {
    this.#dependencies = dependencies;
  }

  /** Answers how many assistants ended. */
  execute(familyId: string): number {
    const { clients, codes, assistantTokens, connections, transactions, clock } =
      this.#dependencies;
    const now = clock.now();
    const before = (keptMs: number): Date => new Date(now.getTime() - keptMs);
    return transactions.run(() => {
      codes.removeExpired(familyId, before(ASSISTANT_CODE_KEPT_MS));
      assistantTokens.removeExpired(familyId, now);
      const left = connections
        .listActive(familyId)
        .filter(({ id, kind }) => kind === "assistant" && !assistantTokens.hasAny(familyId, id));
      for (const { id } of left) connections.end(familyId, id, now);
      clients.removeStale(familyId, {
        unusedBefore: before(UNUSED_CLIENT_KEPT_MS),
        leftBefore: before(LEFT_CLIENT_KEPT_MS),
      });
      return left.length;
    });
  }
}
