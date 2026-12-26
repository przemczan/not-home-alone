import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { problemTypes } from "@nothomealone/contracts";
import type { Clock } from "../clock.ts";
import type { CountRequest } from "../http/api-rate-limit.ts";
import type { AssistantCaller, AssistantResolver } from "../http/caller.ts";
import { HttpProblem, problem, sendProblem } from "../http/problems.ts";
import { RateLimiter, type RateLimitRule } from "../http/rate-limit.ts";
import { requestContextOf } from "../http/request-context.ts";
import { bearerTokenOf } from "../http/session-credential.ts";
import type { AssistantServer } from "./assistant-server.ts";

export const MCP_PATH = "/mcp";

/** Per connection (docs/integrations/assistants.md#signing-in). */
const CALLS_RULE: RateLimitRule = { limit: 120, windowMs: 60_000 };

const JSON_RPC_INVALID_REQUEST = -32600;

export interface McpEndpointOptions {
  /** The instance's address, the one a browser's request may come from. */
  readonly origin: string;
  readonly assistants: AssistantResolver;
  /** Where an app without a token learns how to sign in. */
  readonly metadataAddress: string;
  /** The scope an app is told to ask for. */
  readonly scope: string;
  readonly server: AssistantServer;
  readonly clock: Clock;
  readonly countRequest: CountRequest;
}

declare module "fastify" {
  interface FastifyRequest {
    /** The assistant calling the MCP server; null on every other route. */
    assistantCaller: AssistantCaller | null;
  }
}

/**
 * The MCP server's address, open to assistants' access tokens alone: neither a session nor an
 * integration session gets in, nor a page of another site.
 */
export async function registerMcpEndpoint(
  app: FastifyInstance,
  options: McpEndpointOptions,
): Promise<void> {
  const calls = new RateLimiter([CALLS_RULE], options.clock);
  await app.register(async (mcp) => {
    mcp.decorateRequest("assistantCaller", null);
    // Before the body is read, so a stranger's is never parsed.
    mcp.addHook("onRequest", async (request, reply) => {
      options.countRequest(request);
      void reply.header("cache-control", "no-store");
      const { origin } = request.headers;
      if (origin !== undefined && origin !== options.origin) {
        throw new HttpProblem(403, problemTypes.forbidden, {
          detail: "The request comes from another site's page.",
        });
      }
      const token = bearerTokenOf(request.headers.authorization);
      const { familyId } = requestContextOf(request);
      const caller = token === undefined ? null : options.assistants.resolve(familyId, token);
      if (caller === null) {
        throw new HttpProblem(401, problemTypes.signInRequired, {
          headers: { "www-authenticate": challenge(options, token !== undefined) },
        });
      }
      calls.assertAllowed(caller.connectionId, "Too many calls. Try again later.");
      calls.record(caller.connectionId);
      request.assistantCaller = caller;
    });
    mcp.post(MCP_PATH, async (request, reply) => answerCall(options, request, reply));
    // Stateless: there is no stream to open and no MCP session to end.
    mcp.route({
      method: ["GET", "DELETE"],
      url: MCP_PATH,
      handler: async (_request, reply) =>
        sendProblem(reply.header("allow", "POST"), problem(405, problemTypes.methodNotAllowed)),
    });
  });
}

/** Names the sign-in's metadata (RFC 9728), and says when it was the token that was refused. */
function challenge({ metadataAddress, scope }: McpEndpointOptions, refusedToken: boolean): string {
  const parameters = [
    ...(refusedToken ? ['error="invalid_token"'] : []),
    `resource_metadata="${metadataAddress}"`,
    `scope="${scope}"`,
  ];
  return `Bearer ${parameters.join(", ")}`;
}

async function answerCall(
  { origin, server }: McpEndpointOptions,
  { body, headers, assistantCaller }: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  if (assistantCaller === null) throw new HttpProblem(401, problemTypes.signInRequired);
  // One call a request: a batch would get past the limit of calls.
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return reply.code(400).send(jsonRpcError(null, JSON_RPC_INVALID_REQUEST, "Invalid request"));
  }
  const request = new Request(new URL(MCP_PATH, origin), {
    method: "POST",
    headers: protocolHeaders(headers),
    body: JSON.stringify(body),
  });
  const answer = await server(assistantCaller, request, body);
  const contentType = answer.headers.get("content-type");
  if (contentType !== null) void reply.type(contentType);
  return reply.code(answer.status).send(await answer.text());
}

/** What the protocol reads of the request; the token and the rest stay here. */
function protocolHeaders(headers: FastifyRequest["headers"]): Headers {
  const passed = new Headers();
  for (const [name, value] of Object.entries(headers)) {
    const read = name === "accept" || name === "content-type" || name.startsWith("mcp-");
    if (read && typeof value === "string") passed.set(name, value);
  }
  return passed;
}

function jsonRpcError(id: unknown, code: number, message: string): object {
  return { jsonrpc: "2.0", id, error: { code, message } };
}
