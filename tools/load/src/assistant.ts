// An assistant such as Claude, connected as a member connects one: it registers, the member allows
// it, it swaps the code for tokens, and calls the MCP server's actions with them
// (docs/integrations/assistants.md#signing-in).
import { createHash, randomBytes } from "node:crypto";
import { assistantSignInRoutes, type AssistantModule } from "@nothomealone/contracts";
import { z } from "zod";
import { ApiError, type ApiSession } from "./api.ts";

/** Where the assistant is sent back to; nothing opens it, as the tool reads the code itself. */
const WAY_BACK = "https://assistant.example.test/callback";

/** Tokens are renewed this long before their end, so no call is made with one about to end. */
const RENEW_BEFORE_MS = 5 * 60 * 1000;

const registrationSchema = z.object({ client_id: z.string() });
const tokensSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string(),
  expires_in: z.number(),
});
const toolAnswerSchema = z.object({
  error: z.object({ message: z.string() }).optional(),
  result: z
    .object({
      isError: z.boolean().optional(),
      content: z.array(z.object({ text: z.string().optional() })).optional(),
      structuredContent: z.unknown(),
    })
    .optional(),
});

async function answerOf(response: Response, what: string): Promise<string> {
  const body = await response.text();
  if (!response.ok) {
    throw new ApiError(response.status, `${what} answered ${String(response.status)}: ${body}`);
  }
  return body;
}

/** The JSON-RPC message in an answer, which the server sends as JSON or as one server-sent event. */
function messageIn(body: string): unknown {
  const data = body
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .at(-1);
  return JSON.parse(data === undefined ? body : data.slice("data:".length));
}

export class Assistant {
  readonly #baseUrl: string;
  readonly #clientId: string;
  #accessToken = "";
  #refreshToken = "";
  #renewAt = 0;

  private constructor(baseUrl: string, clientId: string) {
    this.#baseUrl = baseUrl;
    this.#clientId = clientId;
  }

  /** Connects an assistant to the member of `session`, a Parent with a recent sign-in. */
  static async connect(
    session: ApiSession,
    name: string,
    modules: readonly AssistantModule[],
  ): Promise<Assistant> {
    const registered = await fetch(new URL("/oauth/register", session.baseUrl), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ client_name: name, redirect_uris: [WAY_BACK] }),
    });
    const { client_id: clientId } = registrationSchema.parse(
      JSON.parse(await answerOf(registered, "Registering the assistant")),
    );

    const codeVerifier = randomBytes(32).toString("base64url");
    const route = assistantSignInRoutes.allowAssistantSignIn;
    const { redirectTo } = await session.call({
      ...route,
      answer: route.responses[200],
      body: {
        clientId,
        redirectUri: WAY_BACK,
        codeChallenge: createHash("sha256").update(codeVerifier).digest("base64url"),
        codeChallengeMethod: "S256",
        modules,
        outsideCalendars: false,
      },
    });
    const assistant = new Assistant(session.baseUrl, clientId);
    await assistant.#getTokens({
      grant_type: "authorization_code",
      code: new URL(redirectTo).searchParams.get("code") ?? "",
      code_verifier: codeVerifier,
      redirect_uri: WAY_BACK,
    });
    return assistant;
  }

  /** Calls an action and answers its data; throws when the server refuses it. */
  async callAction(name: string, input: Readonly<Record<string, unknown>>): Promise<unknown> {
    if (Date.now() >= this.#renewAt) {
      await this.#getTokens({ grant_type: "refresh_token", refresh_token: this.#refreshToken });
    }
    const response = await fetch(new URL("/mcp", this.#baseUrl), {
      method: "POST",
      headers: {
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
        authorization: `Bearer ${this.#accessToken}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: input },
      }),
    });
    const { error, result } = toolAnswerSchema.parse(messageIn(await answerOf(response, name)));
    if (error !== undefined) throw new Error(`${name}: ${error.message}`);
    if (result === undefined || result.isError === true) {
      throw new Error(`${name}: ${result?.content?.[0]?.text ?? "no result"}`);
    }
    return result.structuredContent;
  }

  async #getTokens(grant: Readonly<Record<string, string>>): Promise<void> {
    const response = await fetch(new URL("/oauth/token", this.#baseUrl), {
      method: "POST",
      body: new URLSearchParams({ client_id: this.#clientId, ...grant }),
    });
    const tokens = tokensSchema.parse(
      JSON.parse(await answerOf(response, "Getting the assistant's tokens")),
    );
    this.#accessToken = tokens.access_token;
    this.#refreshToken = tokens.refresh_token;
    this.#renewAt = Date.now() + tokens.expires_in * 1000 - RENEW_BEFORE_MS;
  }
}
