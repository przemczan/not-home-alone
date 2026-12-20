import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  randomUUID,
  verify,
  type KeyObject,
} from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import { PORT } from "./instance.ts";
import {
  BadRequest,
  escapeHtml,
  readForm,
  sameText,
  sendHtml,
  sendJson,
  signedJwt,
} from "./mock-oidc-provider.ts";

// Sign in with Apple for the end-to-end tests, on loopback: Apple's fixed endpoints
// (`/auth/authorize`, `/auth/token`, `/auth/keys`) at an origin the server under test is pointed at
// with `APPLE_SIGN_IN_ORIGIN`, issuing ID tokens whose issuer is Apple's own. As Apple does, the
// authorize step answers with `response_mode=form_post`: a page that posts `code`, `state` and, on
// a subject's first sign-in to the Services ID only, `user` to the redirect URI. The token
// endpoint takes the client secret Apple takes, an ES256 JWT of the team signed with the Sign in
// with Apple key, and checks it against the key pair the mock made; `/test/private-key` hands that
// key's `.p8` (PKCS #8 PEM) to the tests, to set as the provider's private key.
// playwright.config.ts starts it with `node e2e/support/mock-apple-provider.ts`.

/** The port the mock Apple listens on, next to the other mocks'. */
export const MOCK_APPLE_PORT = PORT + 3;

/** Where the server under test finds Apple's endpoints (`APPLE_SIGN_IN_ORIGIN`). */
export const MOCK_APPLE_ORIGIN = `http://127.0.0.1:${String(MOCK_APPLE_PORT)}`;

/** The issuer every ID token names: Apple's, wherever the endpoints are. */
export const APPLE_ISSUER = "https://appleid.apple.com";

/** The developer team and Sign in with Apple key the mock knows. */
export const MOCK_APPLE_TEAM_ID = "E2ETEAM001";
export const MOCK_APPLE_KEY_ID = "E2EKEY0001";

const CODE_LIFETIME_MS = 60_000;
const ID_TOKEN_LIFETIME_S = 300;
/** Apple refuses a client secret that lasts longer than six months. */
const MAX_CLIENT_SECRET_LIFETIME_S = 15_777_000;

interface IssuedCode {
  readonly clientId: string;
  readonly redirectUri: string;
  readonly codeChallenge: string;
  readonly nonce: string;
  readonly subject: string;
  readonly email: string | undefined;
  readonly expiresAt: number;
}

interface AuthorizeRequest {
  readonly clientId: string;
  readonly redirectUri: string;
  readonly state: string;
  readonly nonce: string;
  readonly codeChallenge: string;
}

/** Starts the mock Apple; answers the server, to close. */
export async function startMockAppleProvider(port: number = MOCK_APPLE_PORT): Promise<Server> {
  // The Sign in with Apple key the admin downloads as a .p8 file, which signs the client secret.
  const appleKey = generateKeyPairSync("ec", { namedCurve: "P-256" });
  // Apple's own ID token signing key, as its /auth/keys answers it.
  const signing = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const signingKeyId = randomUUID();
  const codes = new Map<string, IssuedCode>();
  /** Services ID and subject of every sign-in so far: Apple posts `user` on the first only. */
  const signedInBefore = new Set<string>();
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
    switch (`${request.method ?? ""} ${url.pathname}`) {
      case "GET /auth/keys":
        sendJson(response, 200, {
          keys: [
            {
              ...signing.publicKey.export({ format: "jwk" }),
              kid: signingKeyId,
              use: "sig",
              alg: "RS256",
            },
          ],
        });
        return;
      case "GET /auth/authorize":
        sendHtml(response, authorizePage(origin, checkedAuthorizeRequest(url.searchParams)));
        return;
      case "GET /auth/authorize/approve":
        approve(url.searchParams, response);
        return;
      case "POST /auth/token":
        sendJson(response, 200, exchange(await readForm(request)));
        return;
      case "GET /test/private-key":
        response.writeHead(200, { "content-type": "text/plain", "cache-control": "no-store" });
        response.end(appleKey.privateKey.export({ type: "pkcs8", format: "pem" }));
        return;
      default:
        sendJson(response, 404, { error: "not_found" });
    }
  }

  /** Issues a code for the subject typed, and posts it to the client as Apple's form_post does. */
  function approve(params: URLSearchParams, response: ServerResponse): void {
    const request = checkedAuthorizeRequest(params);
    const subject = params.get("subject")?.trim() ?? "";
    if (subject === "") throw new BadRequest(400, "invalid_request", "A subject is required");
    const email = params.get("email")?.trim();
    const code = randomBytes(24).toString("base64url");
    codes.set(code, {
      clientId: request.clientId,
      redirectUri: request.redirectUri,
      codeChallenge: request.codeChallenge,
      nonce: request.nonce,
      subject,
      email: email === undefined || email === "" ? undefined : email,
      expiresAt: Date.now() + CODE_LIFETIME_MS,
    });
    const fields: [string, string][] = [
      ["code", code],
      ["state", request.state],
    ];
    const firstTime = !signedInBefore.has(`${request.clientId} ${subject}`);
    signedInBefore.add(`${request.clientId} ${subject}`);
    if (firstTime) {
      fields.push([
        "user",
        JSON.stringify({
          name: {
            firstName: params.get("firstName") ?? "",
            lastName: params.get("lastName") ?? "",
          },
          ...(email === undefined || email === "" ? {} : { email }),
        }),
      ]);
    }
    sendHtml(response, formPostPage(request.redirectUri, fields));
  }

  /** Checks the client secret JWT, the code (once), its redirect URI and PKCE; answers the tokens. */
  function exchange(form: URLSearchParams): Record<string, unknown> {
    const clientId = form.get("client_id") ?? "";
    checkClientSecret(appleKey.publicKey, clientId, form.get("client_secret") ?? "");
    if (form.get("grant_type") !== "authorization_code") {
      throw new BadRequest(400, "unsupported_grant_type", "Only authorization_code");
    }
    const code = form.get("code") ?? "";
    const issued = codes.get(code);
    codes.delete(code);
    if (issued === undefined || issued.expiresAt < Date.now() || issued.clientId !== clientId) {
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
    // Apple's boolean claims come as strings, and its relay address as a private email.
    const idToken = signedJwt(signing.privateKey, signingKeyId, {
      iss: APPLE_ISSUER,
      sub: issued.subject,
      aud: clientId,
      iat: now,
      exp: now + ID_TOKEN_LIFETIME_S,
      nonce: issued.nonce,
      nonce_supported: true,
      ...(issued.email === undefined
        ? {}
        : { email: issued.email, email_verified: "true", is_private_email: "true" }),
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

/** The authorize request's parameters, as Sign in with Apple must send them. */
function checkedAuthorizeRequest(params: URLSearchParams): AuthorizeRequest {
  const clientId = params.get("client_id") ?? "";
  if (clientId === "") throw new BadRequest(400, "invalid_client", "A client ID is required");
  if (params.get("response_type") !== "code") {
    throw new BadRequest(400, "unsupported_response_type", "Only code");
  }
  const scope = (params.get("scope") ?? "").split(" ");
  for (const needed of ["openid", "email", "name"]) {
    if (!scope.includes(needed)) throw new BadRequest(400, "invalid_scope", `${needed} is needed`);
  }
  // Apple answers a request for name or email with form_post only.
  if (params.get("response_mode") !== "form_post") {
    throw new BadRequest(400, "invalid_request", "response_mode must be form_post");
  }
  const codeChallenge = params.get("code_challenge") ?? "";
  if (params.get("code_challenge_method") !== "S256" || codeChallenge === "") {
    throw new BadRequest(400, "invalid_request", "PKCE with S256 is required");
  }
  const redirectUri = params.get("redirect_uri") ?? "";
  if (!URL.canParse(redirectUri)) {
    throw new BadRequest(400, "invalid_request", "A redirect URI is required");
  }
  const state = params.get("state") ?? "";
  const nonce = params.get("nonce") ?? "";
  if (state === "" || nonce === "") {
    throw new BadRequest(400, "invalid_request", "A state and a nonce are required");
  }
  return { clientId, redirectUri, state, nonce, codeChallenge };
}

function refuse(why: string): never {
  throw new BadRequest(400, "invalid_client", why);
}

/** Checks Apple's client secret: an ES256 JWT of the team, for the Services ID, short-lived. */
function checkClientSecret(publicKey: KeyObject, clientId: string, secret: string): void {
  const [header, payload, signature, ...rest] = secret.split(".");
  if (header === undefined || payload === undefined || signature === undefined || rest.length > 0) {
    return refuse("The client secret isn't a JWT");
  }
  const valid = verify(
    "sha256",
    Buffer.from(`${header}.${payload}`),
    { key: publicKey, dsaEncoding: "ieee-p1363" },
    Buffer.from(signature, "base64url"),
  );
  if (!valid) refuse("The client secret's signature doesn't match the key");
  const headerJson = jsonOf(header);
  const claims = jsonOf(payload);
  if (headerJson["alg"] !== "ES256" || headerJson["kid"] !== MOCK_APPLE_KEY_ID) {
    refuse("The client secret must be ES256 with the key's ID");
  }
  if (claims["iss"] !== MOCK_APPLE_TEAM_ID) refuse("The client secret's issuer isn't the team");
  if (clientId === "" || claims["sub"] !== clientId) {
    refuse("The client secret's subject isn't the Services ID");
  }
  if (claims["aud"] !== APPLE_ISSUER) refuse("The client secret's audience isn't Apple");
  const now = Math.floor(Date.now() / 1000);
  const issuedAt = claims["iat"];
  const expires = claims["exp"];
  if (
    typeof issuedAt !== "number" ||
    typeof expires !== "number" ||
    issuedAt > now + 60 ||
    expires <= now ||
    expires - issuedAt > MAX_CLIENT_SECRET_LIFETIME_S
  ) {
    refuse("The client secret has expired or lasts too long");
  }
}

function jsonOf(part: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  if (typeof parsed !== "object" || parsed === null)
    throw new BadRequest(400, "invalid_client", "");
  return Object.fromEntries(Object.entries(parsed));
}

/** The page a member signs in on at Apple: here, the tester types who they are. */
function authorizePage(origin: string, request: AuthorizeRequest): string {
  const hidden = Object.entries({
    client_id: request.clientId,
    redirect_uri: request.redirectUri,
    state: request.state,
    nonce: request.nonce,
    code_challenge: request.codeChallenge,
    code_challenge_method: "S256",
    response_type: "code",
    response_mode: "form_post",
    scope: "openid email name",
  })
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`,
    )
    .join("\n");
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Mock Sign in with Apple</title></head>
<body>
<h1>Mock Sign in with Apple</h1>
<form method="get" action="${escapeHtml(origin)}/auth/authorize/approve">
${hidden}
<p><label>Subject <input name="subject" required autocomplete="off"></label></p>
<p><label>Email <input name="email" type="email" autocomplete="off"></label></p>
<p><label>First name <input name="firstName" autocomplete="off"></label></p>
<p><label>Last name <input name="lastName" autocomplete="off"></label></p>
<p><button type="submit">Continue</button></p>
</form>
</body>
</html>`;
}

/** Apple's form_post answer: a page that posts the fields to the redirect URI at once. */
function formPostPage(redirectUri: string, fields: readonly (readonly [string, string])[]): string {
  const inputs = fields
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`,
    )
    .join("\n");
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Mock Sign in with Apple</title></head>
<body onload="document.forms[0].submit()">
<form method="post" action="${escapeHtml(redirectUri)}">
${inputs}
<noscript><button type="submit">Continue</button></noscript>
</form>
</body>
</html>`;
}

// Run on its own, as playwright.config.ts does: listens until stopped.
if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const server = await startMockAppleProvider();
  console.log(`Mock Sign in with Apple at ${MOCK_APPLE_ORIGIN}`);
  const stop = (): void => {
    server.close();
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
