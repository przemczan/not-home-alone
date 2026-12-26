import type { AssistantModule, AssistantSettings } from "@nothomealone/contracts";
import type { LightMyRequestResponse } from "fastify";
import { z } from "zod";
import { apiHeaders } from "../../src/test-support/test-app.ts";
import type { Family, SignedInTestMember } from "./members.ts";

/** Where the helpers' app is sent back to. */
export const ASSISTANT_WAY_BACK = "https://assistant.example.test/callback";

/** The PKCE pair the helpers' app uses (RFC 7636's example). */
const CODE_VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CODE_CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

const mcpAnswerSchema = z.object({ result: z.unknown().optional() });
const actionResultSchema = z.object({
  isError: z.boolean().optional(),
  content: z.array(z.object({ text: z.string() })),
  structuredContent: z.record(z.string(), z.unknown()).optional(),
});
const listedActionsSchema = z.object({
  tools: z.array(
    z.object({
      name: z.string(),
      title: z.string(),
      annotations: z.record(z.string(), z.unknown()),
      inputSchema: z.record(z.string(), z.unknown()),
    }),
  ),
});

/** A form's parameters; an undefined one is left out. */
export type OAuthForm = Readonly<Record<string, string | undefined>>;

export interface ConnectedAssistant {
  readonly clientId: string;
  readonly connectionId: string;
  readonly accessToken: string;
  readonly refreshToken: string;
}

/** The tokens of a token route's answer. */
export interface AnsweredTokens {
  readonly access_token: string;
  readonly refresh_token: string;
}

/** An API request as a signed-in member. */
export function requestAs(
  family: Family,
  { cookie }: Pick<SignedInTestMember, "cookie">,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  url: string,
  payload?: Readonly<Record<string, unknown>>,
): Promise<LightMyRequestResponse> {
  return family.app.inject({
    method,
    url,
    headers: { ...apiHeaders, cookie },
    ...(payload === undefined ? {} : { payload: { ...payload } }),
  });
}

/** Lets members connect assistants, as an admin does; they are off to start with. */
export async function changeAssistantSettings(
  family: Family,
  admin: SignedInTestMember,
  settings: Partial<AssistantSettings> = {},
): Promise<void> {
  const changed = await requestAs(family, admin, "PUT", "/api/v1/integrations/assistant-settings", {
    allowed: true,
    modules: ["calendar", "tasks", "shopping-list", "notes"],
    ...settings,
  });
  assertStatus(changed, 200, "Changing the assistant settings");
}

/** Registers an app as one without a metadata document does, and answers its id. */
export async function registerAssistantApp(
  family: Family,
  metadata: Readonly<Record<string, unknown>> = {},
): Promise<string> {
  const registered = await family.app.inject({
    method: "POST",
    url: "/oauth/register",
    remoteAddress: family.nextAddress(),
    payload: { client_name: "Claude", redirect_uris: [ASSISTANT_WAY_BACK], ...metadata },
  });
  assertStatus(registered, 201, "Registering an app");
  return registered.json<{ client_id: string }>().client_id;
}

/** The member's Allow on the Connect an assistant page. */
export function allowAssistant(
  family: Family,
  member: Pick<SignedInTestMember, "cookie">,
  clientId: string,
  asked: Readonly<Record<string, unknown>> = {},
): Promise<LightMyRequestResponse> {
  return requestAs(family, member, "POST", "/api/v1/assistant-sign-in", {
    clientId,
    redirectUri: ASSISTANT_WAY_BACK,
    codeChallenge: CODE_CHALLENGE,
    codeChallengeMethod: "S256",
    modules: ["tasks"],
    outsideCalendars: false,
    ...asked,
  });
}

/** The one-time code a member's Allow sends the app. */
export async function assistantCode(
  family: Family,
  member: SignedInTestMember,
  clientId: string,
  asked: Readonly<Record<string, unknown>> = {},
): Promise<string> {
  const allowed = await allowAssistant(family, member, clientId, asked);
  assertStatus(allowed, 200, "Allowing an assistant");
  const { redirectTo } = allowed.json<{ redirectTo: string }>();
  const code = new URL(redirectTo).searchParams.get("code");
  if (code === null) throw new Error(`No code in ${redirectTo}`);
  return code;
}

/** Posts a form to an OAuth route, from a new address unless one is given. */
export function postForm(
  family: Family,
  url: "/oauth/token" | "/oauth/revoke",
  form: OAuthForm,
  remoteAddress = family.nextAddress(),
): Promise<LightMyRequestResponse> {
  const given = Object.entries(form).filter(
    (parameter): parameter is [string, string] => parameter[1] !== undefined,
  );
  return family.app.inject({
    method: "POST",
    url,
    remoteAddress,
    headers: { "content-type": "application/x-www-form-urlencoded" },
    payload: new URLSearchParams(given).toString(),
  });
}

/** The app's swap of a code; `changed` replaces or leaves out parameters. */
export function swapAssistantCode(
  family: Family,
  clientId: string,
  code: string,
  changed: OAuthForm = {},
): Promise<LightMyRequestResponse> {
  return postForm(family, "/oauth/token", {
    grant_type: "authorization_code",
    client_id: clientId,
    code,
    code_verifier: CODE_VERIFIER,
    redirect_uri: ASSISTANT_WAY_BACK,
    ...changed,
  });
}

export function refreshAssistant(
  family: Family,
  { clientId, refreshToken }: Pick<ConnectedAssistant, "clientId" | "refreshToken">,
  changed: OAuthForm = {},
): Promise<LightMyRequestResponse> {
  return postForm(family, "/oauth/token", {
    grant_type: "refresh_token",
    client_id: clientId,
    refresh_token: refreshToken,
    ...changed,
  });
}

/** An assistant of the member, connected as an app connects; assistants must be allowed. */
export async function connectAssistant(
  family: Family,
  member: SignedInTestMember,
  asked: Readonly<{ modules?: readonly AssistantModule[]; outsideCalendars?: boolean }> = {},
): Promise<ConnectedAssistant> {
  const clientId = await registerAssistantApp(family);
  const code = await assistantCode(family, member, clientId, asked);
  const swapped = await swapAssistantCode(family, clientId, code);
  assertStatus(swapped, 200, "Swapping the code");
  const tokens = swapped.json<AnsweredTokens>();
  const row = family.database.sqlite
    .prepare<[string], { id: string }>("SELECT id FROM connections WHERE client_id = ?")
    .get(clientId);
  if (row === undefined) throw new Error("The app has no connection");
  return {
    clientId,
    connectionId: row.id,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
  };
}

/** A call to the MCP server; without a token when undefined. */
export function callMcp(
  family: Family,
  token: string | undefined,
  options: {
    readonly headers?: Readonly<Record<string, string>>;
    readonly payload?: Readonly<Record<string, unknown>>;
    readonly remoteAddress?: string;
  } = {},
): Promise<LightMyRequestResponse> {
  return family.app.inject({
    method: "POST",
    url: "/mcp",
    remoteAddress: options.remoteAddress ?? family.nextAddress(),
    headers: {
      accept: "application/json, text/event-stream",
      ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
      ...options.headers,
    },
    payload: { jsonrpc: "2.0", id: 1, method: "tools/list", ...options.payload },
  });
}

/** What an action answered: its data, or `refused` with why. */
export type ActionAnswer = Readonly<Record<string, unknown>> & { readonly refused?: string };

/** Calls one of the MCP server's actions, as Claude does. */
export async function callAction(
  family: Family,
  { accessToken }: Pick<ConnectedAssistant, "accessToken">,
  name: string,
  input: Readonly<Record<string, unknown>> = {},
): Promise<ActionAnswer> {
  const result = actionResultSchema.parse(
    await mcpResult(family, accessToken, "tools/call", { name, arguments: input }),
  );
  if (result.isError === true) return { refused: result.content.map(({ text }) => text).join(" ") };
  return result.structuredContent ?? {};
}

export type ListedAction = z.infer<typeof listedActionsSchema>["tools"][number];

/** The actions the assistant is offered now. */
export async function listActions(
  family: Family,
  { accessToken }: Pick<ConnectedAssistant, "accessToken">,
): Promise<readonly ListedAction[]> {
  const { tools } = listedActionsSchema.parse(await mcpResult(family, accessToken, "tools/list"));
  return tools;
}

/** The result of an MCP request; throws for a protocol error, such as an action it doesn't have. */
export async function mcpResult(
  family: Family,
  token: string,
  method: string,
  params: Readonly<Record<string, unknown>> = {},
): Promise<unknown> {
  const response = await callMcp(family, token, { payload: { method, params } });
  assertStatus(response, 200, method);
  // The older protocol versions answer as an event stream of one message.
  const data = /^data: (?<json>\{.*\})$/mu.exec(response.body)?.groups?.["json"];
  const { result } = mcpAnswerSchema.parse(JSON.parse(data ?? response.body));
  if (result === undefined) throw new Error(`${method} failed: ${response.body}`);
  return result;
}

function assertStatus(response: LightMyRequestResponse, status: number, what: string): void {
  if (response.statusCode === status) return;
  throw new Error(`${what} failed: ${String(response.statusCode)} ${response.body}`);
}
