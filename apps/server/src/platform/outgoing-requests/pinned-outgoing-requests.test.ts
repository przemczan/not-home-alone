import { readFileSync } from "node:fs";
import {
  createServer as createHttpServer,
  type IncomingMessage,
  type RequestListener,
  type Server,
} from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { FakeHostResolver } from "../../test-support/fake-host-resolver.ts";
import type { OutgoingReach, OutgoingRequest } from "./outgoing-request.ts";
import { PinnedOutgoingRequests } from "./pinned-outgoing-requests.ts";
import type { ResolvedAddress } from "./public-address.ts";

const tls = "../../../test-fixtures/tls/";
const cert = readFileSync(
  fileURLToPath(new URL(`${tls}push-service.crt`, import.meta.url)),
  "utf8",
);
const key = readFileSync(fileURLToPath(new URL(`${tls}push-service.key`, import.meta.url)), "utf8");

const loopback: ResolvedAddress = { address: "127.0.0.1", family: 4 };

const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map((server) => {
      server.closeAllConnections();
      return new Promise((done) => server.close(done));
    }),
  );
});

async function listen(
  handler: RequestListener,
  create: (listener: RequestListener) => Server = createHttpServer,
): Promise<number> {
  const server = create(handler);
  servers.push(server);
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("Not listening on a port");
  return address.port;
}

function requestsTo(url: string, addresses: readonly ResolvedAddress[]): PinnedOutgoingRequests {
  const resolver = new FakeHostResolver();
  resolver.answer(new URL(url).hostname, addresses);
  return new PinnedOutgoingRequests({ resolver, trustedCertificates: cert });
}

/** Sends to a host that resolves to `addresses`; a short time limit, as nothing should need more. */
function send(
  url: string,
  addresses: readonly ResolvedAddress[],
  extra: Partial<OutgoingRequest> = {},
) {
  return requestsTo(url, addresses).send({
    url: new URL(url),
    reach: "home-network-or-own-machine",
    method: "GET",
    headers: {},
    maxBytes: 1000,
    timeoutMs: 5000,
    ...extra,
  });
}

const notAllowed = { kind: "failed", reason: "address-not-allowed" };

describe("PinnedOutgoingRequests", () => {
  it("posts the body and headers to a local service and answers any status", async () => {
    let received: { request: IncomingMessage; body: string } | undefined;
    const port = await listen((request, response) => {
      let body = "";
      request.on("data", (chunk: Buffer) => (body += chunk.toString("utf8")));
      request.on("end", () => {
        received = { request, body };
        response.writeHead(402).end("no credit");
      });
    });

    const result = await send(`http://model.test:${String(port)}/v1/chat?x=1`, [loopback], {
      method: "POST",
      headers: { authorization: "Bearer secret" },
      body: "zażółć",
    });

    expect(result).toEqual({ kind: "answered", status: 402, body: Buffer.from("no credit") });
    expect(received?.body).toBe("zażółć");
    expect(received?.request).toMatchObject({ method: "POST", url: "/v1/chat?x=1" });
    expect(received?.request.headers).toMatchObject({
      authorization: "Bearer secret",
      "user-agent": "NotHomeAlone",
      host: `model.test:${String(port)}`,
    });
  });

  it("speaks https:// under the host's own name", async () => {
    const port = await listen(
      (_request, response) => response.end("ok"),
      (listener) => createHttpsServer({ cert, key }, listener),
    );
    expect(await send(`https://push.example.test:${String(port)}/`, [loopback])).toMatchObject({
      kind: "answered",
      status: 200,
    });
  });

  it.each<[string, OutgoingReach, string, readonly string[]]>([
    ["http:// outside the home network", "public", "http://ai.test/", ["93.184.215.14"]],
    ["a home address as a public one", "public", "https://ai.test/", ["192.168.1.20"]],
    [
      "a name with one address at home as a public one",
      "public",
      "https://ai.test/",
      ["93.184.215.14", "192.168.1.20"],
    ],
    ["a public address as a home one", "home-network", "https://ai.test/", ["93.184.215.14"]],
    ["the server itself, not asked for", "home-network", "http://ai.test/", ["127.0.0.1"]],
    ["a link-local address", "home-network-or-own-machine", "http://ai.test/", ["169.254.169.254"]],
    ["another scheme", "home-network-or-own-machine", "ftp://ai.test/", ["192.168.1.20"]],
  ])("refuses %s", async (_what, reach, url, addresses) => {
    const resolved = addresses.map((address) => ({ address, family: 4 }) as const);
    expect(await send(url, resolved, { reach })).toEqual(notAllowed);
  });

  it("connects only to the home addresses of a name that has a public one too", async () => {
    const port = await listen((_request, response) => response.end("home"));
    const result = await send(`http://nas.test:${String(port)}/`, [
      { address: "2606:2800:21f:cb07::1", family: 6 },
      loopback,
    ]);
    expect(result).toMatchObject({ kind: "answered", body: Buffer.from("home") });
  });

  it("answers a redirect instead of following it", async () => {
    const paths: (string | undefined)[] = [];
    const port = await listen((request, response) => {
      paths.push(request.url);
      response.writeHead(307, { location: "/elsewhere" }).end();
    });
    expect(await send(`http://ai.test:${String(port)}/`, [loopback])).toMatchObject({
      status: 307,
    });
    expect(paths).toEqual(["/"]);
  });

  it("gives up on an answer that is too late, too large or no longer waited for", async () => {
    const silent = await listen((_request, response) => response.write("{"));
    const large = await listen((_request, response) => response.end("x".repeat(1001)));
    const url = `http://ai.test:${String(silent)}/`;
    const left = new AbortController();
    const cancelled = send(url, [loopback], { signal: left.signal });
    left.abort();

    expect(await send(url, [loopback], { timeoutMs: 50 })).toEqual({
      kind: "failed",
      reason: "timed-out",
    });
    expect(await cancelled).toEqual({ kind: "failed", reason: "cancelled" });
    expect(await send(`http://ai.test:${String(large)}/`, [loopback])).toEqual({
      kind: "failed",
      reason: "too-large",
    });
  });

  it("answers a status with its Retry-After, without waiting for the body", async () => {
    const port = await listen((_request, response) => {
      response.writeHead(503, { "retry-after": "120" }).write("a body that never ends");
    });
    const url = `http://hook.test:${String(port)}/`;
    const result = await requestsTo(url, [loopback]).sendForStatus({
      url: new URL(url),
      reach: "home-network-or-own-machine",
      method: "POST",
      headers: {},
      body: "{}",
      timeoutMs: 5000,
    });
    expect(result).toEqual({ kind: "answered", status: 503, retryAfter: "120" });
  });

  it("gives up on a server that switches protocols instead of answering", async () => {
    const port = await listen((request) => {
      request.socket.end(
        "HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n",
      );
    });
    expect(await send(`http://ai.test:${String(port)}/`, [loopback])).toEqual({
      kind: "failed",
      reason: "unreachable",
    });
  });

  it("answers unreachable for a host with no address or nothing listening", async () => {
    const port = await listen((request) => request.socket.destroy());
    const unreachable = { kind: "failed", reason: "unreachable" };
    expect(await send("http://unknown.test/", [])).toEqual(unreachable);
    expect(await send(`http://ai.test:${String(port)}/`, [loopback])).toEqual(unreachable);
  });
});
