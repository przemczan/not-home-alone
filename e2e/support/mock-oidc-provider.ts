import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  randomUUID,
  sign,
  timingSafeEqual,
  type KeyObject,
} from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import { PORT } from "./instance.ts";

// A generic OpenID Connect provider for the end-to-end tests, as an admin's own identity provider
// would be: discovery, a signing key, an authorize page where the tester types the subject the
// provider vouches for, and a token endpoint that answers an RS256-signed ID token. It is plain
// HTTP on loopback, which the server allows outside production (docs/accounts-and-access/spec.md).
// playwright.config.ts starts it with `node e2e/support/mock-oidc-provider.ts`.
//
// Every path prefix is an issuer of its own: `http://127.0.0.1:<port>/<tenant>`, so each run of a
// test can add a provider with a fresh issuer, as the server allows one provider per issuer.

/** The port the mock provider listens on, next to the instance's. */
export const MOCK_OIDC_PORT = PORT + 1;

/** The mock provider's origin; an issuer is this, or this and a path. */
export const MOCK_OIDC_ORIGIN = `http://127.0.0.1:${String(MOCK_OIDC_PORT)}`;

/** The one client the mock provider knows: the instance under test. */
export const MOCK_OIDC_CLIENT_ID = "nothomealone-e2e";
export const MOCK_OIDC_CLIENT_SECRET = "e2e-client-secret";

/** The issuer of a tenant: a fresh one per provider the tests add. */
export function mockOidcIssuer(tenant: string): string {
  if (!TENANT.test(tenant)) throw new Error(`Not a tenant: ${tenant}`);
  return `${MOCK_OIDC_ORIGIN}/${tenant}`;
}

const TENANT = /^[A-Za-z0-9-]{1,64}$/;
const CODE_LIFETIME_MS = 60_000;
const ID_TOKEN_LIFETIME_S = 300;

interface IssuedCode {
  readonly issuer: string;
  readonly redirectUri: string;
  readonly codeChallenge: string;
  readonly nonce: string | undefined;
  readonly subject: string;
  readonly email: string | undefined;
  readonly expiresAt: number;
}

/** A request the provider refuses, answered as OAuth's error JSON. */
export class BadRequest extends Error {
  readonly status: number;
  readonly error: string;

  constructor(status: number, error: string, description: string) {
    super(description);
    this.status = status;
    this.error = error;
  }
}

/** Starts the mock provider; answers the server, to close. */
export async function startMockOidcProvider(port: number = MOCK_OIDC_PORT): Promise<Server> {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const keyId = randomUUID();
  const codes = new Map<string, IssuedCode>();
  const origin = `http://127.0.0.1:${String(port)}`;

  const server = createServer((request, response) => {
    handle(request, response).catch((error: unknown) => {
      if (error instanceof BadRequest) {
        sendJson(response, error.status, { error: error.error, error_description: error.message });
        return;
      }
      sendJson(response, 500, { error: "server_error", error_description: String(error) });
    });
  });

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? "/", origin);
    const route = routeOf(url.pathname);
    if (route === undefined) {
      sendJson(response, 404, { error: "not_found" });
      return;
    }
    const issuer = `${origin}${route.prefix}`;
    switch (`${request.method ?? ""} ${route.endpoint}`) {
      case "GET /.well-known/openid-configuration":
        sendJson(response, 200, discoveryDocument(issuer));
        return;
      case "GET /jwks":
        sendJson(response, 200, {
          keys: [{ ...publicKey.export({ format: "jwk" }), kid: keyId, use: "sig", alg: "RS256" }],
        });
        return;
      case "GET /authorize":
        sendHtml(response, authorizePage(issuer, url.searchParams));
        return;
      case "GET /authorize/approve":
        approve(issuer, url.searchParams, response);
        return;
      case "POST /token":
        sendJson(response, 200, exchange(issuer, request, await readForm(request)));
        return;
      default:
        sendJson(response, 405, { error: "method_not_allowed" });
    }
  }

  /** Issues a code for the subject typed, and sends the browser back to the client. */
  function approve(issuer: string, params: URLSearchParams, response: ServerResponse): void {
    const request = checkedAuthorizeRequest(params);
    const subject = params.get("subject")?.trim() ?? "";
    if (subject === "") throw new BadRequest(400, "invalid_request", "A subject is required");
    const email = params.get("email")?.trim();
    const code = randomBytes(24).toString("base64url");
    codes.set(code, {
      issuer,
      redirectUri: request.redirectUri,
      codeChallenge: request.codeChallenge,
      nonce: request.nonce,
      subject,
      email: email === undefined || email === "" ? undefined : email,
      expiresAt: Date.now() + CODE_LIFETIME_MS,
    });
    const back = new URL(request.redirectUri);
    back.searchParams.set("code", code);
    if (request.state !== undefined) back.searchParams.set("state", request.state);
    back.searchParams.set("iss", issuer);
    response.writeHead(302, { location: back.href, "cache-control": "no-store" });
    response.end();
  }

  /** Checks the client, the code (once), its redirect URI and PKCE; answers the tokens. */
  function exchange(
    issuer: string,
    request: IncomingMessage,
    form: URLSearchParams,
  ): Record<string, unknown> {
    const client = clientOf(request, form);
    if (
      client.id !== MOCK_OIDC_CLIENT_ID ||
      !sameText(client.secret ?? "", MOCK_OIDC_CLIENT_SECRET)
    ) {
      throw new BadRequest(401, "invalid_client", "Unknown client or wrong secret");
    }
    if (form.get("grant_type") !== "authorization_code") {
      throw new BadRequest(400, "unsupported_grant_type", "Only authorization_code");
    }
    const code = form.get("code") ?? "";
    const issued = codes.get(code);
    // A code works once, whatever happens next.
    codes.delete(code);
    if (issued === undefined || issued.expiresAt < Date.now() || issued.issuer !== issuer) {
      throw new BadRequest(400, "invalid_grant", "Unknown, used or expired code");
    }
    if (form.get("redirect_uri") !== issued.redirectUri) {
      throw new BadRequest(400, "invalid_grant", "The redirect URI differs");
    }
    const verifier = form.get("code_verifier") ?? "";
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    if (verifier === "" || !sameText(challenge, issued.codeChallenge)) {
      throw new BadRequest(400, "invalid_grant", "PKCE verification failed");
    }
    const now = Math.floor(Date.now() / 1000);
    const idToken = signedJwt(privateKey, keyId, {
      iss: issuer,
      sub: issued.subject,
      aud: MOCK_OIDC_CLIENT_ID,
      iat: now,
      exp: now + ID_TOKEN_LIFETIME_S,
      ...(issued.nonce === undefined ? {} : { nonce: issued.nonce }),
      ...(issued.email === undefined ? {} : { email: issued.email, email_verified: true }),
    });
    return {
      access_token: randomBytes(24).toString("base64url"),
      token_type: "Bearer",
      expires_in: ID_TOKEN_LIFETIME_S,
      id_token: idToken,
    };
  }

  server.listen(port, "127.0.0.1");
  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  return server;
}

/** The endpoint a path names, after any tenant's prefix. */
function routeOf(
  pathname: string,
): { readonly prefix: string; readonly endpoint: string } | undefined {
  for (const endpoint of [
    "/.well-known/openid-configuration",
    "/authorize/approve",
    "/authorize",
    "/token",
    "/jwks",
  ]) {
    if (!pathname.endsWith(endpoint)) continue;
    const prefix = pathname.slice(0, -endpoint.length);
    if (prefix === "" || (prefix.startsWith("/") && TENANT.test(prefix.slice(1)))) {
      return { prefix, endpoint };
    }
  }
  return undefined;
}

function discoveryDocument(issuer: string): Record<string, unknown> {
  return {
    issuer,
    authorization_endpoint: `${issuer}/authorize`,
    token_endpoint: `${issuer}/token`,
    jwks_uri: `${issuer}/jwks`,
    response_types_supported: ["code"],
    subject_types_supported: ["public"],
    grant_types_supported: ["authorization_code"],
    code_challenge_methods_supported: ["S256"],
    id_token_signing_alg_values_supported: ["RS256"],
    token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post"],
    scopes_supported: ["openid", "email", "profile"],
    claims_supported: ["iss", "sub", "aud", "exp", "iat", "nonce", "email", "email_verified"],
    authorization_response_iss_parameter_supported: true,
  };
}

interface AuthorizeRequest {
  readonly redirectUri: string;
  readonly state: string | undefined;
  readonly nonce: string | undefined;
  readonly codeChallenge: string;
}

/** The authorize request's parameters, as the client must send them. */
function checkedAuthorizeRequest(params: URLSearchParams): AuthorizeRequest {
  if (params.get("client_id") !== MOCK_OIDC_CLIENT_ID) {
    throw new BadRequest(400, "unauthorized_client", "Unknown client");
  }
  if (params.get("response_type") !== "code") {
    throw new BadRequest(400, "unsupported_response_type", "Only code");
  }
  const scope = (params.get("scope") ?? "").split(" ");
  if (!scope.includes("openid")) throw new BadRequest(400, "invalid_scope", "openid is required");
  const codeChallenge = params.get("code_challenge") ?? "";
  if (params.get("code_challenge_method") !== "S256" || codeChallenge === "") {
    throw new BadRequest(400, "invalid_request", "PKCE with S256 is required");
  }
  const redirectUri = params.get("redirect_uri") ?? "";
  if (!URL.canParse(redirectUri)) {
    throw new BadRequest(400, "invalid_request", "A redirect URI is required");
  }
  return {
    redirectUri,
    state: params.get("state") ?? undefined,
    nonce: params.get("nonce") ?? undefined,
    codeChallenge,
  };
}

/** The page a member signs in on at the provider: here, the tester types who they are. */
function authorizePage(issuer: string, params: URLSearchParams): string {
  checkedAuthorizeRequest(params);
  const hidden = [...params]
    .filter(([name]) => name !== "subject" && name !== "email")
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`,
    )
    .join("\n");
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Mock OpenID provider</title></head>
<body>
<h1>Mock OpenID provider</h1>
<p>Issuer: <code>${escapeHtml(issuer)}</code></p>
<form method="get" action="${escapeHtml(issuer)}/authorize/approve">
${hidden}
<p><label>Subject <input name="subject" required autocomplete="off"></label></p>
<p><label>Email <input name="email" type="email" autocomplete="off"></label></p>
<p><button type="submit">Sign in</button></p>
</form>
</body>
</html>`;
}

/** The client's credentials, from HTTP Basic (client_secret_basic) or the form (client_secret_post). */
function clientOf(
  request: IncomingMessage,
  form: URLSearchParams,
): { readonly id: string | null; readonly secret: string | null } {
  const authorization = request.headers.authorization ?? "";
  if (authorization.startsWith("Basic ")) {
    const decoded = Buffer.from(authorization.slice("Basic ".length), "base64").toString("utf8");
    const colon = decoded.indexOf(":");
    if (colon === -1) return { id: null, secret: null };
    return {
      id: formDecoded(decoded.slice(0, colon)),
      secret: formDecoded(decoded.slice(colon + 1)),
    };
  }
  return { id: form.get("client_id"), secret: form.get("client_secret") };
}

/** RFC 6749 § 2.3.1: each part of HTTP Basic's client credentials is form-encoded first. */
function formDecoded(text: string): string {
  return decodeURIComponent(text.replaceAll("+", " "));
}

function base64urlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

export function signedJwt(key: KeyObject, keyId: string, claims: Record<string, unknown>): string {
  const header = { alg: "RS256", typ: "JWT", kid: keyId };
  const input = `${base64urlJson(header)}.${base64urlJson(claims)}`;
  const signature = sign("sha256", Buffer.from(input), key).toString("base64url");
  return `${input}.${signature}`;
}

export function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function readForm(request: IncomingMessage): Promise<URLSearchParams> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
}

export function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, {
    "content-type": "application/json",
    "cache-control": "no-store",
  });
  response.end(JSON.stringify(body));
}

export function sendHtml(response: ServerResponse, html: string): void {
  response.writeHead(200, {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
  });
  response.end(html);
}

export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// Run on its own, as playwright.config.ts does: listens until stopped.
if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const server = await startMockOidcProvider();
  console.log(`Mock OpenID provider at ${MOCK_OIDC_ORIGIN}`);
  const stop = (): void => {
    server.close();
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
