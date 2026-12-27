import { randomUUID } from "node:crypto";
import { appLinkWith } from "../domain/app-sign-in-code.ts";
import type { AssistantModule } from "../domain/assistant-settings.ts";
import {
  ASSISTANT_CODE_LIFETIME_MS,
  clientDetailsOf,
  isLoopbackRedirect,
  isRegisteredRedirect,
  metadataDocumentUrl,
  type AssistantClient,
  type ClientMetadata,
  type ClientRefusal,
} from "../domain/assistant-sign-in.ts";
import {
  AssistantModuleNotOffered,
  AssistantSignInInvalid,
  RecentSignInRequired,
} from "../domain/errors.ts";
import type {
  AssistantClientRepository,
  AssistantCodeRepository,
} from "../ports/assistant-repositories.ts";
import type { ClientMetadataSource } from "../ports/client-metadata-source.ts";
import type { Clock } from "../ports/clock.ts";
import type { SessionRepository } from "../ports/session-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertAllowed, assertRecentSignIn, type Actor } from "./actor.ts";
import type { AssistantOffers, AssistantRefusal } from "./assistant-offers.ts";
import { reachFields, type AssistantReach } from "./assistants.ts";

/** The MCP server's address, the one resource an assistant's tokens are for. */
export function mcpAddress(origin: string): string {
  return `${origin}/mcp`;
}

/** Registers an app that has no metadata document (RFC 7591); answers why its details are refused. */
export class RegisterAssistantClient {
  readonly #clients: AssistantClientRepository;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly clients: AssistantClientRepository;
    readonly clock: Clock;
  }) {
    this.#clients = dependencies.clients;
    this.#clock = dependencies.clock;
  }

  execute(familyId: string, metadata: ClientMetadata): AssistantClient | ClientRefusal {
    const details = clientDetailsOf(metadata);
    if (typeof details === "string") return details;
    const client: AssistantClient = {
      id: randomUUID(),
      familyId,
      ...details,
      createdAt: this.#clock.now(),
      lastUsedAt: null,
    };
    this.#clients.save(client);
    return client;
  }
}

/** The app's request, as the Connect an assistant page received it. */
export interface AssistantSignInRequest {
  readonly clientId: string;
  readonly redirectUri: string;
  readonly state?: string | undefined;
  readonly resource?: string | undefined;
}

export interface CheckedAssistantSignIn {
  readonly appName: string;
  readonly returnHost: string;
  readonly onThisComputer: boolean;
  readonly refusal: AssistantRefusal | null;
  readonly modules: readonly AssistantModule[];
  /** The way back that tells the app the member didn't allow it. */
  readonly cancelTo: string;
}

/**
 * An app's request to connect as the signed-in member's assistant
 * (docs/integrations/assistants.md#connecting): checked for the page, then allowed by the member
 * with a one-time code sent to the app.
 */
export class AssistantSignIn {
  readonly #clients: AssistantClientRepository;
  readonly #codes: AssistantCodeRepository;
  readonly #metadata: ClientMetadataSource;
  readonly #offers: AssistantOffers;
  readonly #sessions: Pick<SessionRepository, "findById">;
  readonly #tokens: TokenGenerator;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #origin: string;

  constructor(dependencies: {
    readonly clients: AssistantClientRepository;
    readonly codes: AssistantCodeRepository;
    readonly metadata: ClientMetadataSource;
    readonly offers: AssistantOffers;
    readonly sessions: Pick<SessionRepository, "findById">;
    readonly tokens: TokenGenerator;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    /** The instance's address, which is also the sign-in's issuer. */
    readonly origin: string;
  }) {
    this.#clients = dependencies.clients;
    this.#codes = dependencies.codes;
    this.#metadata = dependencies.metadata;
    this.#offers = dependencies.offers;
    this.#sessions = dependencies.sessions;
    this.#tokens = dependencies.tokens;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#origin = dependencies.origin;
  }

  /** Saves nothing. Throws `AssistantSignInInvalid` for a request the page must not answer. */
  async read(actor: Actor, request: AssistantSignInRequest): Promise<CheckedAssistantSignIn> {
    const client = await this.#clientOf(actor.familyId, request);
    return {
      appName: client.name,
      returnHost: new URL(request.redirectUri).host,
      onThisComputer: isLoopbackRedirect(request.redirectUri),
      refusal: this.#offers.refusalFor(actor),
      modules: this.#offers.offeredTo(actor),
      cancelTo: this.#wayBack(request, { error: "access_denied" }),
    };
  }

  /** Answers the app's way back with the code. The app's details are read and checked again. */
  async allow(
    actor: Actor & { readonly sessionId: string },
    request: AssistantSignInRequest & AssistantReach & { readonly codeChallenge: string },
  ): Promise<string> {
    assertAllowed(actor, ({ role }) => role === "parent");
    assertRecentSignIn(actor, this.#clock.now());
    const { familyId, memberId } = actor;
    const client = await this.#clientOf(familyId, request);
    const code = this.#tokens.newToken();
    this.#transactions.run(() => {
      // It may have ended while the app's details were read, which must leave no code behind.
      if (this.#sessions.findById(familyId, actor.sessionId) === undefined) {
        throw new RecentSignInRequired();
      }
      const offered = this.#offers.offeredTo(actor);
      if (!request.modules.every((key) => offered.includes(key))) {
        throw new AssistantModuleNotOffered();
      }
      const { modules, outsideCalendars } = reachFields(request);
      const now = this.#clock.now();
      this.#clients.save(client);
      this.#codes.add({
        id: randomUUID(),
        familyId,
        memberId,
        clientId: client.id,
        codeHash: this.#tokens.hashOf(code),
        codeChallenge: request.codeChallenge,
        redirectUri: request.redirectUri,
        modules: modules.map(({ key }) => key),
        outsideCalendars,
        createdAt: now,
        expiresAt: new Date(now.getTime() + ASSISTANT_CODE_LIFETIME_MS),
        usedAt: null,
        connectionId: null,
      });
    });
    return this.#wayBack(request, { code });
  }

  async #clientOf(familyId: string, request: AssistantSignInRequest): Promise<AssistantClient> {
    if (request.resource !== undefined && request.resource !== mcpAddress(this.#origin)) {
      throw new AssistantSignInInvalid("another-resource");
    }
    const documentUrl = metadataDocumentUrl(request.clientId);
    const client =
      documentUrl === undefined
        ? this.#clients.find(familyId, request.clientId)
        : await this.#documentedClient(familyId, documentUrl);
    if (client === undefined) throw new AssistantSignInInvalid("unknown-app");
    if (!isRegisteredRedirect(client, request.redirectUri)) {
      throw new AssistantSignInInvalid("way-back-not-registered");
    }
    return client;
  }

  async #documentedClient(familyId: string, documentUrl: URL): Promise<AssistantClient> {
    const metadata = await this.#metadata.read(documentUrl);
    const details = metadata === undefined ? undefined : clientDetailsOf(metadata);
    if (details === undefined || typeof details === "string") {
      throw new AssistantSignInInvalid("app-details-unusable");
    }
    return {
      id: documentUrl.href,
      familyId,
      ...details,
      createdAt: this.#clock.now(),
      lastUsedAt: null,
    };
  }

  /** The app's way back; `iss` tells the app which server answered (RFC 9207). */
  #wayBack(
    { redirectUri, state }: AssistantSignInRequest,
    answer: Readonly<Record<string, string>>,
  ): string {
    return appLinkWith(redirectUri, {
      ...answer,
      ...(state === undefined ? {} : { state }),
      iss: this.#origin,
    });
  }
}
