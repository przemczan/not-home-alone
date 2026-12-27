/**
 * The family server the iPhone app's UI tests use (docs/mobile-app/decisions/0035-sign-in-and-live-updates-on-ios.md):
 * the built NotHomeAlone server with a small family on it, behind an HTTPS proxy, as the app speaks https only. The
 * tests steer it through a plain HTTP port on loopback, which stands for the rest of the family and for the network:
 *
 *   GET  /family       where the server is, who signs in on the phone, the names of their list and document, who is on
 *                      the map for them, and a place of the family
 *   GET  /items        the names of the list's items, as the server has them
 *   POST /items        {"name": …}: another member adds an item to the list
 *   GET  /chat-files   the files sent to the family's General conversation, the newest message's first
 *   GET  /avatar       {"url": …}: where the photo of who signs in on the phone downloads, null while they have none
 *   GET  /sockets      every live-updates socket the app asked for so far, and whether its token came in the header
 *   GET  /map-tiles    every tile of the family's map the app asked for so far, and whether its token came in the header
 *   POST /map-tiles    {"fail": true}: the server fails at every tile, until {"fail": false}
 *   GET  /phone-location
 *                      {"state": …, "latest": …}: who signs in on the phone, as the member on their map sees them
 *   GET  /phone-way    every position the server has from the phone, oldest first
 *   POST /watching     {"watch": true}: that member has the map open, so the phone sends live, until {"watch": false}
 *   POST /connection   {"open": false}: nothing answers at the server's address, until {"open": true}
 *
 * Usage, after `pnpm build` and `pnpm map-assets`: node apps/mobile/scripts/ios-family-server.ts <folder>
 * The folder holds two certificates for localhost: server.crt and server.key, which the phone trusts, and untrusted.crt
 * and untrusted.key, which it doesn't and which the port after the server's shows. The server's data goes there too.
 */
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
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
/** Longer than a test's pauses: Node's 5 seconds can close a connection just as a browser sends a form on it. */
const IDLE_CONNECTION_TIMEOUT_MS = 120_000;
const LIST_NAME = "Weekly shop";
const DOCUMENT_TITLE = "Home insurance";
const DOCUMENT_FILE = "policy.pdf";
/** Who shares their location with the member on the phone. */
const MAP_MEMBER_NAME = "Tomek";
/** The family's places, 3 km apart: Tomek is at the second now, on his way from the first. */
const HOME = { name: "Home", latitude: 52.2297, longitude: 20.99, icon: "home" };
const SCHOOL = { name: "School", latitude: 52.24, longitude: 21.03, icon: "school" };
const POSITION_ACCURACY_M = 12;
/** As an open map does; the server forgets a map that stops. */
const WATCH_RENEWAL_MS = 60_000;
/** Longer than a run of the tests. */
const PHONE_WAY_MS = 3 * 60 * 60 * 1000;
const APP_SIGN_IN_LINK = "com.notnullsoft.nothomealone:/app-sign-in";
const MAP_TILES_PATH = "/api/v1/location/tiles/";

const serverRoot = path.join(import.meta.dirname, "..", "..", "server");
const serverDist = path.join(serverRoot, "dist");

/** One live-updates socket the app asked for. */
interface SocketSeen {
  readonly bearer: boolean;
  opened: boolean;
  closed: boolean;
}

/** One tile of the family's map the app asked for. */
interface TileSeen {
  readonly bearer: boolean;
  /** The answer's status; null until there is one. */
  status: number | null;
}

/** What the app asked the proxies for. */
class Traffic {
  readonly sockets: SocketSeen[] = [];
  readonly tiles: TileSeen[] = [];
  tilesFail = false;
}

interface Member {
  readonly id: string;
  readonly username: string;
  readonly password: string;
  readonly session: ApiSession;
}

/** The API as one member uses it, on a session of their own. */
interface ApiSession {
  /** Answers the body, and throws unless it went well. */
  readonly call: (method: string, route: string, body?: unknown) => Promise<unknown>;
  /** Uploads a file whole; answers the stored file's id. */
  readonly upload: (name: string, mediaType: string, bytes: Buffer) => Promise<string>;
}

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
    MAP_ASSETS_DIR: mapAssetsFolder(),
  };
  execFileSync(process.execPath, [
    path.join(serverRoot, "src/modules/location/adapters/maps/make-small-map.fixtures.ts"),
    dataDirectory,
  ]);
  await startServer(environment);
  const { admin, phoneMember } = await makeFamily(environment);
  const listId = textAt(
    await admin.session.call("POST", "/shopping-list/lists", { name: LIST_NAME }),
    "id",
  );
  await phoneMember.session.call("POST", "/documents", {
    title: DOCUMENT_TITLE,
    fileIds: [
      await phoneMember.session.upload(DOCUMENT_FILE, "application/pdf", pdfWith(DOCUMENT_TITLE)),
    ],
  });
  await admin.session.call("POST", `/shopping-list/lists/${listId}/items`, { name: "Milk" });
  await putOnTheMap(admin, phoneMember);

  const traffic = new Traffic();
  const proxy = new HttpsProxy(PROXY_PORT, certificateIn(directory, "server"), traffic);
  await proxy.open();
  await new HttpsProxy(UNTRUSTED_PORT, certificateIn(directory, "untrusted"), traffic).open();
  await startControl({ admin, phoneMember, listId, traffic, proxy });
  console.log(`The family's server is at ${PUBLIC_ORIGIN}`);
}

/** The map's fonts and sprites, as `pnpm map-assets` leaves them. */
function mapAssetsFolder(): string {
  const folder = path.join(serverRoot, ".map-assets");
  if (!existsSync(folder)) throw new Error("No map fonts and sprites: run `pnpm map-assets` first");
  return folder;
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
  const admin = { username: "tomek", password: newPassword(), session: apiSession() };
  const token = tokenOf(setupLink.trim());
  const started = await admin.session.call("POST", "/setup/second-factor/start", { token });
  const { code } = await nextTotpCode(textAt(started, "setupKey"), null);
  const checked = await admin.session.call("POST", "/setup/second-factor/check", {
    token,
    enrolmentToken: textAt(started, "enrolmentToken"),
    code,
  });
  await admin.session.call("POST", "/setup", {
    token,
    username: admin.username,
    displayName: MAP_MEMBER_NAME,
    password: admin.password,
    familyName: "Nowakowie",
    timeZone: "Europe/Warsaw",
    secondFactor: { enrolmentToken: textAt(checked, "enrolmentToken"), code },
  });

  const phoneMember = { username: "anna", password: newPassword(), session: apiSession() };
  const added = await admin.session.call("POST", "/members", {
    username: phoneMember.username,
    displayName: "Anna",
    role: "parent",
  });
  await phoneMember.session.call("POST", "/setup", {
    token: tokenOf(textAt(added, "setupLink", "url")),
    password: phoneMember.password,
  });
  const members = listAt(await admin.session.call("GET", "/members"), "members");
  const idOf = ({ username }: { readonly username: string }): string =>
    textAt(
      members.find((member) => valueAt(member, "username") === username),
      "id",
    );
  return {
    admin: { ...admin, id: idOf(admin) },
    phoneMember: { ...phoneMember, id: idOf(phoneMember) },
  };
}

/** Tomek and Anna share their location with each other; Tomek's phone sends his way to School, and he checks in there. */
async function putOnTheMap(admin: Member, phoneMember: Member): Promise<void> {
  const shareWith = async (member: Member, other: Member): Promise<unknown> =>
    member.session.call("PUT", "/location/sharing", {
      shareWith: [other.id],
      pausedUntil: null,
      stopped: false,
      checkInRecipients: [other.id],
    });
  await shareWith(admin, phoneMember);
  await shareWith(phoneMember, admin);
  for (const place of [HOME, SCHOOL]) await admin.session.call("POST", "/location/places", place);

  const phone = apiSession(await appSignIn(admin));
  const sharedSince = Date.now();
  const way = [0, 0.3, 0.7, 1].map((part, index) => ({
    id: randomUUID(),
    recordedAt: new Date(sharedSince + index * 1000).toISOString(),
    latitude: HOME.latitude + (SCHOOL.latitude - HOME.latitude) * part,
    longitude: HOME.longitude + (SCHOOL.longitude - HOME.longitude) * part,
    accuracyM: POSITION_ACCURACY_M,
    mode: "moving",
    moving: part > 0 && part < 1,
    batteryPercent: 64,
  }));
  const sent = await phone.call("POST", "/location/positions", { positions: way });
  const refused = listAt(sent, "refused");
  if (refused.length > 0) throw new Error(`Refused positions: ${JSON.stringify(refused)}`);
  await phone.call("POST", "/location/check-ins", {
    text: "arrived",
    recipientIds: [phoneMember.id],
    position: {
      latitude: SCHOOL.latitude,
      longitude: SCHOOL.longitude,
      accuracyM: POSITION_ACCURACY_M,
      recordedAt: new Date().toISOString(),
    },
    postToChat: true,
  });
}

/** Signs the member in on an app too, as only the app may send positions and check-ins; answers its bearer token. */
async function appSignIn({ session }: Member): Promise<string> {
  const codeVerifier = randomUUID() + randomUUID();
  const issued = await session.call("POST", "/app-sign-in/codes", {
    redirectUri: APP_SIGN_IN_LINK,
    codeChallenge: createHash("sha256").update(codeVerifier).digest("base64url"),
    codeChallengeMethod: "S256",
    state: randomUUID(),
  });
  const answer = await apiSession().call("POST", "/app-sign-in/token", {
    code: new URL(textAt(issued, "redirectTo")).searchParams.get("code"),
    codeVerifier,
    redirectUri: APP_SIGN_IN_LINK,
  });
  return textAt(answer, "token");
}

/** Letters and digits only, as the test types it on the Simulator's keyboard. */
function newPassword(): string {
  return randomUUID().replaceAll("-", "");
}

function tokenOf(setupLink: string): string {
  return new URL(setupLink).hash.slice(1);
}

/** Calls the API as the web app does, keeping the session's cookies, or as the app does, with its `bearerToken`. */
function apiSession(bearerToken?: string): ApiSession {
  const cookies = new Map<string, string>();
  const send = async (
    method: string,
    route: string,
    headers: Record<string, string>,
    body?: string | Uint8Array<ArrayBuffer>,
  ): Promise<Response> => {
    const response = await fetch(`http://${LOOPBACK}:${String(SERVER_PORT)}${route}`, {
      method,
      headers: {
        origin: PUBLIC_ORIGIN,
        "x-nha-request": "1",
        ...(bearerToken === undefined
          ? { cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; ") }
          : { authorization: `Bearer ${bearerToken}` }),
        ...headers,
      },
      ...(body === undefined ? {} : { body }),
    });
    if (!response.ok) {
      throw new Error(`${method} ${route}: ${String(response.status)} ${await response.text()}`);
    }
    for (const cookie of response.headers.getSetCookie()) {
      const [pair = ""] = cookie.split(";");
      const equals = pair.indexOf("=");
      cookies.set(pair.slice(0, equals), pair.slice(equals + 1));
    }
    return response;
  };
  return {
    call: async (method, route, body) => {
      const jsonHeaders = { "content-type": "application/json" };
      const response = await (body === undefined
        ? send(method, `/api/v1${route}`, {})
        : send(method, `/api/v1${route}`, jsonHeaders, JSON.stringify(body)));
      const text = await response.text();
      return text === "" ? undefined : JSON.parse(text);
    },
    upload: async (name, mediaType, bytes) => {
      const tus = { "tus-resumable": "1.0.0" };
      const created = await send("POST", "/api/v1/uploads", {
        ...tus,
        "upload-length": String(bytes.length),
        "upload-metadata": `filename ${base64(name)},filetype ${base64(mediaType)}`,
      });
      const sent = await send(
        "PATCH",
        headerOf(created, "location"),
        { ...tus, "upload-offset": "0", "content-type": "application/offset+octet-stream" },
        Uint8Array.from(bytes),
      );
      return headerOf(sent, "upload-file-id");
    },
  };
}

function base64(text: string): string {
  return Buffer.from(text).toString("base64");
}

function headerOf(response: Response, name: string): string {
  const value = response.headers.get(name);
  if (value === null) throw new Error(`No ${name} in the answer`);
  return value;
}

/** A PDF of one page that says `text`, whole enough for the phone's own preview. */
function pdfWith(text: string): Buffer {
  const drawing = `BT /F1 24 Tf 40 200 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${String(drawing.length)} >>\nstream\n${drawing}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${String(index + 1)} 0 obj\n${object}\nendobj\n`;
    return `${String(offset).padStart(10, "0")} 00000 n \n`;
  });
  const size = String(objects.length + 1);
  const table = `xref\n0 ${size}\n0000000000 65535 f \n${offsets.join("")}`;
  const trailer = `trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${String(pdf.length)}\n%%EOF\n`;
  return Buffer.from(pdf + table + trailer, "latin1");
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
  readonly #traffic: Traffic;
  readonly #connections = new Set<Socket>();

  constructor(port: number, certificate: Certificate, traffic: Traffic) {
    this.#port = port;
    this.#traffic = traffic;
    this.#server = https.createServer({ ...certificate }, (request, response) => {
      this.#passOn(request, response);
    });
    this.#server.keepAliveTimeout = IDLE_CONNECTION_TIMEOUT_MS;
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
    if (request.url?.startsWith(MAP_TILES_PATH) === true && !isBrowser(request)) {
      const seen: TileSeen = { bearer: hasBearer(request), status: null };
      this.#traffic.tiles.push(seen);
      response.on("finish", () => {
        seen.status = response.statusCode;
      });
      if (this.#traffic.tilesFail) {
        response.writeHead(500).end();
        return;
      }
    }
    const upstream = http.request(upstreamOf(request), (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.rawHeaders);
      answer.pipe(response);
    });
    upstream.on("error", (error) => {
      console.error(`${String(request.method)} ${String(request.url)} failed: ${error.message}`);
      response.destroy();
    });
    response.on("close", () => upstream.destroy());
    request.pipe(upstream);
  }

  #passSocketOn(request: IncomingMessage, client: Duplex, head: Buffer): void {
    const seen: SocketSeen = {
      bearer: hasBearer(request),
      opened: false,
      closed: false,
    };
    // The web page in the sign-in sheet opens one too, with its cookie.
    if (!isBrowser(request)) this.#traffic.sockets.push(seen);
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

function hasBearer(request: IncomingMessage): boolean {
  return request.headers.authorization?.startsWith("Bearer ") === true;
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
  readonly traffic: Traffic;
  readonly proxy: HttpsProxy;
}

/** The port the tests steer the family and the network through. */
async function startControl({
  admin,
  phoneMember,
  listId,
  traffic,
  proxy,
}: Control): Promise<void> {
  let watchRenewal: NodeJS.Timeout | undefined;
  const watch = async (memberIds: readonly string[]): Promise<unknown> =>
    admin.session.call("PUT", "/location/watching", { memberIds });
  const list = `/shopping-list/lists/${listId}`;
  const routes: Record<string, (body: unknown) => Promise<unknown>> = {
    "GET /family": async () => ({
      server: new URL(PUBLIC_ORIGIN).host,
      username: phoneMember.username,
      password: phoneMember.password,
      list: LIST_NAME,
      mapMember: MAP_MEMBER_NAME,
      place: SCHOOL.name,
      document: DOCUMENT_TITLE,
      documentFile: DOCUMENT_FILE,
    }),
    "GET /items": async () => itemNames(await admin.session.call("GET", list)),
    "POST /items": async (body) => {
      await admin.session.call("POST", `${list}/items`, { name: textAt(body, "name") });
      return {};
    },
    "GET /chat-files": async () => {
      const chat = await admin.session.call("GET", "/chat/conversations");
      const generalId = textAt(listAt(chat, "conversations")[0], "id");
      const page = await admin.session.call("GET", `/chat/conversations/${generalId}/files`);
      return listAt(page, "files").map((found) => valueAt(found, "file"));
    },
    "GET /avatar": async () => {
      const members = listAt(await admin.session.call("GET", "/members"), "members");
      const member = members.find((one) => valueAt(one, "username") === phoneMember.username);
      return { url: valueAt(member, "avatarUrl") ?? null };
    },
    "GET /sockets": async () => traffic.sockets,
    "GET /map-tiles": async () => traffic.tiles,
    "POST /map-tiles": async (body) => {
      traffic.tilesFail = valueAt(body, "fail") === true;
      return {};
    },
    "GET /phone-location": async () => {
      const members = listAt(await admin.session.call("GET", "/location/members"), "members");
      const member = members.find((one) => valueAt(one, "memberId") === phoneMember.id);
      return { state: textAt(member, "state"), latest: valueAt(member, "latest") ?? null };
    },
    "GET /phone-way": async () => {
      const range = new URLSearchParams({
        from: new Date(Date.now() - PHONE_WAY_MS).toISOString(),
        to: new Date().toISOString(),
      });
      const history = `/location/members/${phoneMember.id}/history?${range.toString()}`;
      return listAt(await phoneMember.session.call("GET", history), "positions");
    },
    "POST /watching": async (body) => {
      clearInterval(watchRenewal);
      const watched = valueAt(body, "watch") === true ? [phoneMember.id] : [];
      await watch(watched);
      if (watched.length > 0) {
        watchRenewal = setInterval(
          () => void watch(watched).catch(console.error),
          WATCH_RENEWAL_MS,
        );
      }
      return {};
    },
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
  return listAt(list, "items").map((item) => textAt(item, "name"));
}

function listAt(value: unknown, key: string): readonly unknown[] {
  const found = valueAt(value, key);
  if (!Array.isArray(found)) throw new Error(`No list of ${key} in the answer`);
  return found;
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
