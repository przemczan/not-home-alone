import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Clock } from "../../../../platform/clock.ts";
import type { CountRequest } from "../../../../platform/http/api-rate-limit.ts";
import {
  clientAddressKey,
  RateLimiter,
  type RateLimitRule,
} from "../../../../platform/http/rate-limit.ts";
import { auditOriginOf, requestContextOf } from "../../../../platform/http/request-context.ts";
import { mcpAddress, type RegisterAssistantClient } from "../../application/assistant-sign-in.ts";
import type { AssistantTokens, IssuedAssistantTokens } from "../../application/assistant-tokens.ts";
import { AssistantTokenRefused, type AssistantTokenRefusal } from "../../domain/errors.ts";
import { clientMetadataSchema } from "./client-metadata-schema.ts";

const HOUR_MS = 60 * 60 * 1000;
/** Per address (docs/integrations/assistants.md#signing-in). */
const REGISTRATION_RULE: RateLimitRule = { limit: 10, windowMs: HOUR_MS };
/** Per address and app. */
const TOKEN_RULE: RateLimitRule = { limit: 60, windowMs: HOUR_MS };
/** Far more than an app's details or a token request take. */
const BODY_LIMIT_BYTES = 32 * 1024;

/** The one scope of an access token; the modules are ticked on the page, not asked for as scopes. */
export const ASSISTANT_SCOPE = "family";
const OFFLINE_SCOPE = "offline_access";

const PROTECTED_RESOURCE_PATH = "/.well-known/oauth-protected-resource";

/** Where the MCP server's metadata is, which it names when it refuses a request (RFC 9728). */
export function protectedResourceMetadataAddress(origin: string): string {
  return `${origin}${PROTECTED_RESOURCE_PATH}/mcp`;
}

/** What the OAuth routes need of the use cases. */
export interface OAuthServices {
  readonly registerAssistantClient: Pick<RegisterAssistantClient, "execute">;
  readonly assistantTokens: Pick<
    AssistantTokens,
    "isKnownClient" | "swapCode" | "refresh" | "revoke"
  >;
}

export interface OAuthRoutesOptions {
  /** The instance's address, which is the issuer. */
  readonly origin: string;
  readonly clock: Clock;
  readonly countRequest: CountRequest;
}

/** Why a token request is refused before any use case, in OAuth's words (RFC 6749 §5.2). */
type OAuthError = AssistantTokenRefusal | "invalid_request" | "unsupported_grant_type";

/**
 * The OAuth routes an assistant signs in through (docs/integrations/api.md#assistant-sign-in).
 * They are outside `/api/` and the route table, as OAuth sets their paths, forms and errors. None
 * reads a cookie, so another site's page gains nothing by calling one.
 */
export async function registerOAuthRoutes(
  app: FastifyInstance,
  services: OAuthServices,
  options: OAuthRoutesOptions,
): Promise<void> {
  await app.register(async (oauth) => {
    oauth.addHook("onRequest", async (request, reply) => {
      options.countRequest(request);
      void reply.header("cache-control", "no-store");
    });
    addMetadataRoutes(oauth, options.origin);
    addRegistrationRoute(oauth, services, options.clock);
    await oauth.register(async (forms) => {
      takeFormsOnly(forms);
      addTokenRoute(forms, services, options.clock);
      addRevocationRoute(forms, services);
    });
  });
}

function addMetadataRoutes(app: FastifyInstance, origin: string): void {
  const protectedResource = {
    resource: mcpAddress(origin),
    authorization_servers: [origin],
    scopes_supported: [ASSISTANT_SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "NotHomeAlone",
  };
  for (const path of [PROTECTED_RESOURCE_PATH, `${PROTECTED_RESOURCE_PATH}/mcp`]) {
    app.get(path, async () => protectedResource);
  }
  const authorizationServer = {
    issuer: origin,
    authorization_endpoint: `${origin}/connect-assistant`,
    token_endpoint: `${origin}/oauth/token`,
    registration_endpoint: `${origin}/oauth/register`,
    revocation_endpoint: `${origin}/oauth/revoke`,
    scopes_supported: [ASSISTANT_SCOPE, OFFLINE_SCOPE],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    authorization_response_iss_parameter_supported: true,
    client_id_metadata_document_supported: true,
  };
  app.get("/.well-known/oauth-authorization-server", async () => authorizationServer);
}

function addRegistrationRoute(app: FastifyInstance, services: OAuthServices, clock: Clock): void {
  const registrations = new RateLimiter([REGISTRATION_RULE], clock);
  app.post("/oauth/register", { bodyLimit: BODY_LIMIT_BYTES }, async (request, reply) => {
    const { familyId, clientAddress } = requestContextOf(request);
    useOnce(registrations, clientAddressKey(clientAddress));
    const metadata = clientMetadataSchema.safeParse(request.body);
    if (!metadata.success) return reply.code(400).send({ error: "invalid_client_metadata" });
    const client = services.registerAssistantClient.execute(familyId, metadata.data);
    if (typeof client === "string") return reply.code(400).send({ error: client });
    return reply.code(201).send({
      client_id: client.id,
      client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
      client_name: client.name,
      redirect_uris: client.redirectUris,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      scope: `${ASSISTANT_SCOPE} ${OFFLINE_SCOPE}`,
    });
  });
}

function addTokenRoute(
  app: FastifyInstance,
  { assistantTokens }: OAuthServices,
  clock: Clock,
): void {
  const tokenRequests = new RateLimiter([TOKEN_RULE], clock);
  app.post("/oauth/token", { bodyLimit: BODY_LIMIT_BYTES }, async (request, reply) => {
    const { familyId, clientAddress } = requestContextOf(request);
    const form = formOf(request);
    const address = clientAddressKey(clientAddress);
    const clientId = form?.["client_id"];
    // An app nobody registered has no limit of its own, or made-up ids would get round it.
    const known = clientId !== undefined && assistantTokens.isKnownClient(familyId, clientId);
    useOnce(tokenRequests, known ? `${address} ${clientId}` : address);
    if (form === undefined || clientId === undefined) return refuse(reply, "invalid_request");
    try {
      const issued = issueFor(assistantTokens, { ...form, client_id: clientId }, request);
      return typeof issued === "string"
        ? refuse(reply, issued)
        : await reply.send(tokenBody(issued));
    } catch (error) {
      if (error instanceof AssistantTokenRefused) return refuse(reply, error.reason);
      throw error;
    }
  });
}

/** The tokens the form asks for, or what is wrong with the form; throws `AssistantTokenRefused`. */
function issueFor(
  assistantTokens: OAuthServices["assistantTokens"],
  form: Form & { readonly client_id: string },
  request: FastifyRequest,
): IssuedAssistantTokens | OAuthError {
  const context = requestContextOf(request);
  const { client_id: clientId, resource } = form;
  switch (form["grant_type"]) {
    case "authorization_code": {
      const { code, code_verifier: codeVerifier, redirect_uri: redirectUri } = form;
      if (code === undefined || codeVerifier === undefined || redirectUri === undefined) {
        return "invalid_request";
      }
      return assistantTokens.swapCode(
        context.familyId,
        { clientId, code, codeVerifier, redirectUri, resource },
        auditOriginOf(context),
      );
    }
    case "refresh_token": {
      const { refresh_token: refreshToken } = form;
      if (refreshToken === undefined) return "invalid_request";
      return assistantTokens.refresh(
        context.familyId,
        { clientId, refreshToken, resource },
        auditOriginOf(context),
      );
    }
    case undefined:
      return "invalid_request";
    default:
      return "unsupported_grant_type";
  }
}

/** Answers 200 whether or not the token was one, as RFC 7009 asks. */
function addRevocationRoute(app: FastifyInstance, { assistantTokens }: OAuthServices): void {
  app.post("/oauth/revoke", { bodyLimit: BODY_LIMIT_BYTES }, async (request, reply) => {
    const context = requestContextOf(request);
    const { client_id: clientId, token } = formOf(request) ?? {};
    if (clientId === undefined || token === undefined) return refuse(reply, "invalid_request");
    assistantTokens.revoke(context.familyId, { clientId, token }, auditOriginOf(context));
    return reply.code(200).send();
  });
}

function tokenBody(issued: IssuedAssistantTokens): Readonly<Record<string, string | number>> {
  return {
    access_token: issued.accessToken,
    token_type: "Bearer",
    expires_in: issued.expiresInSeconds,
    refresh_token: issued.refreshToken,
    scope: `${ASSISTANT_SCOPE} ${OFFLINE_SCOPE}`,
  };
}

function refuse(reply: FastifyReply, error: OAuthError): FastifyReply {
  return reply.code(error === "invalid_client" ? 401 : 400).send({ error });
}

function useOnce(limiter: RateLimiter, key: string): void {
  limiter.assertAllowed(key);
  limiter.record(key);
}

type Form = Readonly<Partial<Record<string, string>>>;

/** Reads form bodies, and refuses any other with 415: the API's parsers are left out here. */
function takeFormsOnly(app: FastifyInstance): void {
  app.removeAllContentTypeParsers();
  app.addContentTypeParser(
    "application/x-www-form-urlencoded",
    { parseAs: "string" },
    (_request, body, done) => {
      done(null, new URLSearchParams(body.toString()));
    },
  );
}

/**
 * The form's parameters, an empty one left out; undefined when there is no form or it gives a
 * parameter twice, which OAuth forbids (RFC 6749 §3.2).
 */
function formOf({ body }: FastifyRequest): Form | undefined {
  if (!(body instanceof URLSearchParams)) return undefined;
  const names = [...body.keys()];
  if (new Set(names).size !== names.length) return undefined;
  return Object.fromEntries([...body].filter(([, value]) => value !== ""));
}
