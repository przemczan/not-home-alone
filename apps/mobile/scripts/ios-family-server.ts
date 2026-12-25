/**
 * The family server the iPhone app's UI tests use (docs/mobile-app/decisions/0035-sign-in-and-live-updates-on-ios.md):
 * the built NotHomeAlone server with a small family on it, behind an HTTPS proxy, as the app speaks https only. The
 * tests steer it through a plain HTTP port on loopback, which stands for the rest of the family and for the network:
 *
 *   GET  /family       where the server is, who signs in on the phone, and their shopping list's name
 *   GET  /items        the names of the list's items, as the server has them
 *   POST /items        {"name": …}: another member adds an item to the list
 *   GET  /sockets      every live-updates socket the app asked for so far, and whether its token came in the header
 *   POST /connection   {"open": false}: nothing answers at the server's address, until {"open": true}
 *
 * Usage, after `pnpm build`: node apps/mobile/scripts/ios-family-server.ts <folder>
 * The folder holds two certificates for localhost: server.crt and server.key, which the phone trusts, and untrusted.crt
 * and untrusted.key, which it doesn't and which the port after the server's shows. The server's data goes there too.
 */
import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdirSync, readFileSync } from "node:fs";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import https from "node:https";
import type { Socket } from "node:net";
import path from "node:path";
import { json } from "node:stream/consumers";
import { setTimeout as sleep } from "node:timers/promises";
import type { Duplex } from "node:stream";
import { nextTotpCode } from "../../../e2e/support/totp.ts";

const LOOPBACK = "127.0.0.1";
const SERVER_PORT = 8472;
const PROXY_PORT = 8443;
const UNTRUSTED_PORT = 8444;
const CONTROL_PORT = 8473;
const PUBLIC_ORIGIN = `https://localhost:${String(PROXY_PORT)}`;
const START_TIMEOUT_MS = 60_000;
const LIST_NAME = "Weekly shop";

const serverDist = path.join(import.meta.dirname, "..", "..", "server", "dist");

/** One live-updates socket the app asked for. */
interface SocketSeen {
  readonly bearer: boolean;
  opened: boolean;
  closed: boolean;
}

interface Member {
  readonly username: string;
  readonly password: string;
  /** Calls the API as this member, on a session of their own. */
  readonly call: ApiCall;
}

type ApiCall = (method: string, route: string, body?: unknown) => Promise<unknown>;

async function main(directory: string): Promise<void> {
  const dataDirectory = path.join(directory, "data");
  mkdirSync(dataDirectory, { recursive: true });
  const environment = {
    ...process.env,
    DATA_DIR: dataDirectory,
    LISTEN_HOST: LOOPBACK,
    LISTEN_PORT: String(SERVER_PORT),
    PUBLIC_ORIGIN,
    DEFAULT_LANGUAGE: "en",
    LOG_LEVEL: "warn",
    // Nothing asks GitHub for releases.
    UPDATE_CHECK: "false",
  };
  await startServer(environment);
  const { admin, phoneMember } = await makeFamily(environment);
  const listId = textAt(
    await admin.call("POST", "/shopping-list/lists", { name: LIST_NAME }),
    "id",
  );
  await admin.call("POST", `/shopping-list/lists/${listId}/items`, { name: "Milk" });

  const sockets: SocketSeen[] = [];
  const proxy = new HttpsProxy(PROXY_PORT, certificateIn(directory, "server"), sockets);
  await proxy.open();
  await new HttpsProxy(UNTRUSTED_PORT, certificateIn(directory, "untrusted"), sockets).open();
  await startControl({ admin, phoneMember, listId, sockets, proxy });
  console.log(`The family's server is at ${PUBLIC_ORIGIN}`);
}

/** Starts the built server, which stops with this process, and waits until it answers. */
async function startServer(environment: NodeJS.ProcessEnv): Promise<void> {
  const server = spawn(process.execPath, [path.join(serverDist, "main.js")], {
    env: environment,
    stdio: "inherit",
  });
  process.on("exit", () => server.kill());
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
      process.exit(0);
    });
  }
  server.on("exit", (code) => {
    console.error(`The server stopped, exit code ${String(code)}`);
    process.exit(1);
  });
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (!(await answers(`http://${LOOPBACK}:${String(SERVER_PORT)}/api/v1/health`))) {
    if (Date.now() > deadline) throw new Error("The server didn't start");
    await sleep(200);
  }
}

async function answers(url: string): Promise<boolean> {
  try {
    return (await fetch(url)).ok;
  } catch {
    return false;
  }
}

/** Tomek, the admin, and Anna, who signs in on the phone: she isn't an admin, so she needs no second step. */
async function makeFamily(
  environment: NodeJS.ProcessEnv,
): Promise<{ readonly admin: Member; readonly phoneMember: Member }> {
  const setupLink = execFileSync(
    process.execPath,
    [path.join(serverDist, "cli.js"), "setup-link"],
    { env: environment, encoding: "utf8" },
  );
  const admin = { username: "tomek", password: newPassword(), call: apiSession() };
  const token = tokenOf(setupLink.trim());
  const started = await admin.call("POST", "/setup/second-factor/start", { token });
  const { code } = await nextTotpCode(textAt(started, "setupKey"), null);
  const checked = await admin.call("POST", "/setup/second-factor/check", {
    token,
    enrolmentToken: textAt(started, "enrolmentToken"),
    code,
  });
  await admin.call("POST", "/setup", {
    token,
    username: admin.username,
    displayName: "Tomek",
    password: admin.password,
    familyName: "Nowakowie",
    timeZone: "Europe/Warsaw",
    secondFactor: { enrolmentToken: textAt(checked, "enrolmentToken"), code },
  });

  const phoneMember = { username: "anna", password: newPassword(), call: apiSession() };
  const added = await admin.call("POST", "/members", {
    username: phoneMember.username,
    displayName: "Anna",
    role: "parent",
  });
  await phoneMember.call("POST", "/setup", {
    token: tokenOf(textAt(added, "setupLink", "url")),
    password: phoneMember.password,
  });
  return { admin, phoneMember };
}

/** Letters and digits only, as the test types it on the Simulator's keyboard. */
function newPassword(): string {
  return randomUUID().replaceAll("-", "");
}

function tokenOf(setupLink: string): string {
  return new URL(setupLink).hash.slice(1);
}

/** Calls the API as the web app does, keeping the session's cookies; answers the body, and throws unless it went well. */
function apiSession(): ApiCall {
  const cookies = new Map<string, string>();
  return async (method, route, body) => {
    const response = await fetch(`http://${LOOPBACK}:${String(SERVER_PORT)}/api/v1${route}`, {
      method,
      headers: {
        origin: PUBLIC_ORIGIN,
        "x-nha-request": "1",
        cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${method} ${route}: ${String(response.status)} ${text}`);
    for (const cookie of response.headers.getSetCookie()) {
      const [pair = ""] = cookie.split(";");
      const equals = pair.indexOf("=");
      cookies.set(pair.slice(0, equals), pair.slice(equals + 1));
    }
    return text === "" ? undefined : JSON.parse(text);
  };
}

interface Certificate {
  readonly cert: Buffer;
  readonly key: Buffer;
}

function certificateIn(directory: string, name: string): Certificate {
  return {
    cert: readFileSync(path.join(directory, `${name}.crt`)),
    key: readFileSync(path.join(directory, `${name}.key`)),
  };
}

/** The app's way to the server: ends TLS, passes everything on, and can stop answering. */
class HttpsProxy {
  readonly #port: number;
  readonly #server: https.Server;
  readonly #sockets: SocketSeen[];
  readonly #connections = new Set<Socket>();

  constructor(port: number, certificate: Certificate, sockets: SocketSeen[]) {
    this.#port = port;
    this.#sockets = sockets;
    this.#server = https.createServer({ ...certificate }, (request, response) => {
      this.#passOn(request, response);
    });
    this.#server.on("upgrade", (request: IncomingMessage, client: Duplex, head: Buffer) => {
      this.#passSocketOn(request, client, head);
    });
    this.#server.on("connection", (connection: Socket) => {
      this.#connections.add(connection);
      connection.on("close", () => this.#connections.delete(connection));
    });
  }

  async open(): Promise<void> {
    if (this.#server.listening) return;
    this.#server.listen(this.#port, LOOPBACK);
    await once(this.#server, "listening");
  }

  async close(): Promise<void> {
    if (!this.#server.listening) return;
    const closed = once(this.#server, "close");
    this.#server.close();
    for (const connection of this.#connections) connection.destroy();
    await closed;
  }

  #passOn(request: IncomingMessage, response: ServerResponse): void {
    const upstream = http.request(upstreamOf(request), (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.rawHeaders);
      answer.pipe(response);
    });
    upstream.on("error", () => response.destroy());
    response.on("close", () => upstream.destroy());
    request.pipe(upstream);
  }

  #passSocketOn(request: IncomingMessage, client: Duplex, head: Buffer): void {
    const seen: SocketSeen = {
      bearer: request.headers.authorization?.startsWith("Bearer ") === true,
      opened: false,
      closed: false,
    };
    // The web page in the sign-in sheet opens one too, with its cookie.
    if (!isBrowser(request)) this.#sockets.push(seen);
    client.on("close", () => {
      seen.closed = true;
    });
    const upstream = http.request(upstreamOf(request));
    upstream.on("upgrade", (answer, server: Duplex, first: Buffer) => {
      seen.opened = true;
      client.write(headOf(answer));
      client.write(first);
      server.write(head);
      server.pipe(client).pipe(server);
      server.on("error", () => client.destroy());
      server.on("close", () => client.destroy());
      client.on("close", () => server.destroy());
    });
    // Refused: the app gets the server's own answer.
    upstream.on("response", (answer) => {
      client.write(headOf(answer));
      answer.pipe(client);
    });
    upstream.on("error", () => client.destroy());
    client.on("error", () => upstream.destroy());
    upstream.end();
  }
}

/** Every browser's User-Agent starts so, and the app's own doesn't. */
function isBrowser(request: IncomingMessage): boolean {
  return request.headers["user-agent"]?.startsWith("Mozilla/") === true;
}

function upstreamOf(request: IncomingMessage): http.RequestOptions {
  return {
    host: LOOPBACK,
    port: SERVER_PORT,
    method: request.method,
    path: request.url,
    headers: request.headers,
  };
}

/** The status line and headers of an answer, as they go over the wire. */
function headOf(answer: IncomingMessage): string {
  const lines = [`HTTP/1.1 ${String(answer.statusCode)} ${answer.statusMessage ?? ""}`];
  for (let index = 0; index < answer.rawHeaders.length; index += 2) {
    lines.push(`${answer.rawHeaders[index] ?? ""}: ${answer.rawHeaders[index + 1] ?? ""}`);
  }
  return `${lines.join("\r\n")}\r\n\r\n`;
}

interface Control {
  readonly admin: Member;
  readonly phoneMember: Member;
  readonly listId: string;
  readonly sockets: readonly SocketSeen[];
  readonly proxy: HttpsProxy;
}

/** The port the tests steer the family and the network through. */
async function startControl({
  admin,
  phoneMember,
  listId,
  sockets,
  proxy,
}: Control): Promise<void> {
  const list = `/shopping-list/lists/${listId}`;
  const routes: Record<string, (body: unknown) => Promise<unknown>> = {
    "GET /family": async () => ({
      server: new URL(PUBLIC_ORIGIN).host,
      username: phoneMember.username,
      password: phoneMember.password,
      list: LIST_NAME,
    }),
    "GET /items": async () => itemNames(await admin.call("GET", list)),
    "POST /items": async (body) => {
      await admin.call("POST", `${list}/items`, { name: textAt(body, "name") });
      return {};
    },
    "GET /sockets": async () => sockets,
    "POST /connection": async (body) => {
      await (valueAt(body, "open") === true ? proxy.open() : proxy.close());
      return {};
    },
  };
  const answer = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const route = routes[`${request.method ?? ""} ${request.url ?? ""}`];
    try {
      const body = request.method === "POST" ? await json(request) : undefined;
      const result = await route?.(body);
      response.writeHead(route === undefined ? 404 : 200, { "content-type": "application/json" });
      response.end(JSON.stringify(result ?? {}));
    } catch (error) {
      console.error(error);
      response.writeHead(500).end();
    }
  };
  const control = http.createServer((request, response) => void answer(request, response));
  control.listen(CONTROL_PORT, LOOPBACK);
  await once(control, "listening");
}

function itemNames(list: unknown): string[] {
  const items = valueAt(list, "items");
  if (!Array.isArray(items)) throw new Error("The list has no items");
  return items.map((item) => textAt(item, "name"));
}

function valueAt(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null
    ? Object.getOwnPropertyDescriptor(value, key)?.value
    : undefined;
}

/** The text under the keys, one inside the other. */
function textAt(value: unknown, ...keys: string[]): string {
  const found = keys.reduce(valueAt, value);
  if (typeof found !== "string") throw new Error(`No ${keys.join(".")} in the answer`);
  return found;
}

const [folder] = process.argv.slice(2);
if (folder === undefined) throw new Error("Usage: node ios-family-server.ts <folder>");
await main(path.resolve(folder));
