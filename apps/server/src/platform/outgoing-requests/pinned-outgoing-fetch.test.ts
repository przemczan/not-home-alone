import { readFileSync } from "node:fs";
import {
  createServer as createHttpServer,
  type IncomingMessage,
  type RequestListener,
  type Server,
} from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { FakeHostResolver, PUBLIC_TEST_ADDRESS } from "../../test-support/fake-host-resolver.ts";
import type { HomeNetworkHost } from "./home-network-hosts.ts";
import type { OutgoingFetchRequest, OutgoingFetchResult } from "./outgoing-fetch.ts";
import { PinnedOutgoingFetch } from "./pinned-outgoing-fetch.ts";

const tls = "../../../test-fixtures/tls/";
const cert = readFileSync(
  fileURLToPath(new URL(`${tls}push-service.crt`, import.meta.url)),
  "utf8",
);
const key = readFileSync(fileURLToPath(new URL(`${tls}push-service.key`, import.meta.url)), "utf8");

const loopback = { address: "127.0.0.1", family: 4 } as const;
const noValidators = { etag: null, lastModified: null };

const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map((server) => {
      server.closeAllConnections();
      return new Promise((done) => server.close(done));
    }),
  );
});

/** A local server's port and the requests it got. */
interface Listening {
  readonly port: number;
  readonly requests: IncomingMessage[];
}

async function listen(
  handler: RequestListener,
  create: (listener: RequestListener) => Server = createHttpServer,
): Promise<Listening> {
  const requests: IncomingMessage[] = [];
  const server = create((request, response) => {
    requests.push(request);
    handler(request, response);
  });
  servers.push(server);
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("Not listening on a port");
  return { port: address.port, requests };
}

/** A fetch whose listed hosts resolve to this machine, and every other to a public address. */
function outgoing(...homeNetworkHosts: HomeNetworkHost[]) {
  const resolver = new FakeHostResolver();
  for (const { hostname } of homeNetworkHosts) resolver.answer(hostname, [loopback]);
  const fetcher = new PinnedOutgoingFetch({
    homeNetworkHosts,
    resolver,
    trustedCertificates: cert,
  });
  const fetch = (
    url: string,
    extra: Partial<OutgoingFetchRequest> = {},
  ): Promise<OutgoingFetchResult> =>
    fetcher.fetch({
      url: new URL(url),
      accept: "text/calendar",
      validators: noValidators,
      maxBytes: 1000,
      timeoutMs: 5000,
      ...extra,
    });
  return { resolver, fetcher, fetch };
}

/** Fetches from one local server, listed as `nas.test`. */
async function fetchFrom(
  handler: RequestListener,
  extra: Partial<OutgoingFetchRequest> = {},
): Promise<OutgoingFetchResult> {
  const { port } = await listen(handler);
  return outgoing({ hostname: "nas.test", port }).fetch(`http://nas.test:${String(port)}/`, extra);
}

/** Redirects from `/` on, then answers. */
const answerAfter =
  (redirects: number): RequestListener =>
  (request, response) => {
    const count = Number(request.url?.slice(1));
    if (count === redirects) response.end("done");
    else response.writeHead(307, { Location: `/${String(count + 1)}` }).end();
  };

const notModified: RequestListener = (_request, response) => response.writeHead(304).end();

const gzipped =
  (bytes: number): RequestListener =>
  (_request, response) =>
    response.writeHead(200, { "Content-Encoding": "gzip" }).end(gzipSync(Buffer.alloc(bytes)));

const failure = (reason: string) => ({ kind: "failed", reason });

describe("fetchableUrl", () => {
  const { fetcher } = outgoing(
    { hostname: "nas.test", port: undefined },
    { hostname: "radicale.test", port: 5232 },
    { hostname: "fd00::5", port: 8443 },
  );

  it.each([
    ["https://example.org/a.ics?key=1", "https://example.org/a.ics?key=1"],
    [" WebCal://example.org/a.ics ", "https://example.org/a.ics"],
    ["https://example.org:443/", "https://example.org/"],
    ["http://NAS.test./a.ics", "http://nas.test./a.ics"],
    ["https://nas.test/", "https://nas.test/"],
    ["http://radicale.test:5232/", "http://radicale.test:5232/"],
    ["webcal://radicale.test:5232/", "https://radicale.test:5232/"],
    ["https://[fd00:0::5]:8443/", "https://[fd00::5]:8443/"],
  ])("reads %s as %s", (link, url) => {
    expect(fetcher.fetchableUrl(link)?.href).toBe(url);
  });

  it.each([
    "http://example.org/a.ics",
    "https://example.org:8443/",
    "https://user:secret@example.org/",
    "http://user@nas.test/",
    "http://nas.test:8080/",
    "http://radicale.test/",
    "https://radicale.test:5233/",
    "http://sub.nas.test/",
    "ftp://example.org/a.ics",
    "file:///etc/passwd",
    "example.org/a.ics",
    "",
  ])("refuses %j", (link) => {
    expect(fetcher.fetchableUrl(link)).toBeUndefined();
  });
});

describe("the addresses it connects to", () => {
  it("refuses a private address, and a private one among public ones", async () => {
    const { fetch, resolver } = outgoing();
    resolver.answer("private.test", [loopback]);
    resolver.answer("mixed.test", [PUBLIC_TEST_ADDRESS, { address: "10.0.0.5", family: 4 }]);

    expect(await fetch("https://private.test/")).toEqual(failure("address-not-allowed"));
    expect(await fetch("https://mixed.test/")).toEqual(failure("address-not-allowed"));
    expect(await fetch("https://127.0.0.1/")).toEqual(failure("address-not-allowed"));
    expect(await fetch("https://[::1]/")).toEqual(failure("address-not-allowed"));
  });

  it.each(["169.254.169.254", "0.0.0.0", "224.0.0.1", "::ffff:169.254.169.254", "fe80::1%eth0"])(
    "refuses %s even for a listed host",
    async (address) => {
      const { fetch, resolver } = outgoing({ hostname: "nas.test", port: undefined });
      resolver.answer("nas.test", [loopback, { address, family: address.includes(":") ? 6 : 4 }]);

      expect(await fetch("http://nas.test/")).toEqual(failure("address-not-allowed"));
    },
  );

  it("answers unreachable for a host that doesn't resolve", async () => {
    const { fetch, resolver } = outgoing();
    resolver.answer("gone.test", new Error("ENOTFOUND gone.test"));

    expect(await fetch("https://gone.test/")).toEqual(failure("unreachable"));
  });

  it("fetches from a listed host over TLS, under the URL's own name", async () => {
    const { port, requests } = await listen(
      (_request, response) => {
        response.writeHead(200, { ETag: '"1"', "Set-Cookie": "a=b" }).end("BEGIN:VCALENDAR");
      },
      (listener) => createHttpsServer({ key, cert }, listener),
    );
    const { fetch } = outgoing({ hostname: "push.example.test", port });

    expect(await fetch(`https://push.example.test:${String(port)}/a.ics?key=1`)).toEqual({
      kind: "fetched",
      body: Buffer.from("BEGIN:VCALENDAR"),
      validators: { etag: '"1"', lastModified: null },
    });
    expect(requests[0]?.url).toBe("/a.ics?key=1");
    expect(requests[0]?.headers).toEqual({
      host: `push.example.test:${String(port)}`,
      accept: "text/calendar",
      "accept-encoding": "gzip, br, deflate",
      "user-agent": "NotHomeAlone",
      connection: "close",
    });
  });
});

describe("an address a stranger chose", () => {
  it("never reaches a listed home network host", async () => {
    const { port, requests } = await listen((_request, response) => response.end("secret"));
    const { fetch } = outgoing({ hostname: "nas.test", port });
    const url = `http://nas.test:${String(port)}/`;

    expect(await fetch(url, { strangersAddress: true })).toEqual(failure("address-not-allowed"));
    expect(requests).toEqual([]);
  });
});

describe("redirects", () => {
  it("never connects to an unlisted private address it is redirected to", async () => {
    const inside = await listen((_request, response) => response.end("secret"));
    let location = `http://127.0.0.1:${String(inside.port)}/`;
    const { port } = await listen((_request, response) => {
      response.writeHead(302, { Location: location }).end();
    });
    const { fetch, resolver } = outgoing({ hostname: "nas.test", port });
    resolver.answer("inside.test", [loopback]);

    expect(await fetch(`http://nas.test:${String(port)}/`)).toEqual(failure("address-not-allowed"));
    expect(inside.requests).toEqual([]);

    // Refused for its address alone: a connection to it would answer "unreachable".
    location = "https://inside.test/";
    expect(await fetch(`http://nas.test:${String(port)}/`)).toEqual(failure("address-not-allowed"));
  });

  it("sends validators to the URL's own host only, and takes none from another", async () => {
    const other = await listen((_request, response) => {
      response.writeHead(200, { ETag: '"other"' }).end("moved");
    });
    const own = await listen((request, response) => {
      const location =
        request.url === "/a" ? "/b" : `http://other.test:${String(other.port)}/calendar`;
      response.writeHead(301, { Location: location }).end();
    });
    const { fetch } = outgoing(
      { hostname: "nas.test", port: own.port },
      { hostname: "other.test", port: other.port },
    );

    const result = await fetch(`http://nas.test:${String(own.port)}/a`, {
      validators: { etag: '"1"', lastModified: "Thu, 24 Dec 2026 08:00:00 GMT" },
    });

    expect(result).toEqual({
      kind: "fetched",
      body: Buffer.from("moved"),
      validators: noValidators,
    });
    expect(own.requests.map(({ url, headers }) => [url, headers["if-none-match"]])).toEqual([
      ["/a", '"1"'],
      ["/b", '"1"'],
    ]);
    expect(other.requests[0]?.headers).not.toHaveProperty("if-none-match");
    expect(other.requests[0]?.headers).not.toHaveProperty("if-modified-since");
  });

  it("follows five redirects and no more", async () => {
    expect(await fetchFrom(answerAfter(5))).toMatchObject({ kind: "fetched" });
    expect(await fetchFrom(answerAfter(6))).toEqual(failure("too-many-redirects"));
  });

  it.each([{}, { Location: "http://" }])("refuses a redirect with %j", async (headers) => {
    const result = await fetchFrom((_request, response) => response.writeHead(302, headers).end());

    expect(result).toEqual(failure("unexpected-answer"));
  });
});

describe("answers", () => {
  it("takes a 304 as not modified only when it sent validators", async () => {
    expect(
      await fetchFrom(notModified, { validators: { etag: '"1"', lastModified: null } }),
    ).toEqual({ kind: "not-modified" });
    expect(await fetchFrom(notModified)).toEqual(failure("unexpected-answer"));
  });

  it.each([
    [401, "access-denied"],
    [410, "not-found"],
    [500, "unexpected-answer"],
  ])("answers a %i as %s", async (status, reason) => {
    const result = await fetchFrom((_request, response) => response.writeHead(status).end());

    expect(result).toEqual(failure(reason));
  });

  it("counts the byte limit once decompressed", async () => {
    expect(await fetchFrom(gzipped(1000))).toMatchObject({ body: Buffer.alloc(1000) });
    expect(await fetchFrom(gzipped(100_000))).toEqual(failure("too-large"));
  });

  it("tells a corrupt body from a dropped connection", async () => {
    const whole = gzipSync(Buffer.from("BEGIN:VCALENDAR"));
    const headers = { "Content-Encoding": "gzip" };

    expect(
      await fetchFrom((_request, response) => response.writeHead(200, headers).end("not gzip")),
    ).toEqual(failure("unexpected-answer"));
    expect(
      await fetchFrom((_request, response) => {
        response.writeHead(200, headers);
        response.write(whole.subarray(0, 12), () => response.destroy());
      }),
    ).toEqual(failure("unreachable"));
  });
});

describe("the time limit", () => {
  it.each([{}, { "Content-Encoding": "gzip" }])(
    "covers a stalled body sent with %j, and closes its connection",
    async (headers) => {
      let closed: Promise<unknown> = Promise.resolve();
      const result = await fetchFrom(
        (_request, response) => {
          closed = new Promise((done) => response.on("close", done));
          response.writeHead(200, headers);
          response.write(gzipSync("BEGIN").subarray(0, 12));
        },
        { timeoutMs: 100 },
      );

      expect(result).toEqual(failure("timed-out"));
      await closed;
    },
  );

  it("covers a host name that never resolves", async () => {
    const fetcher = new PinnedOutgoingFetch({
      homeNetworkHosts: [],
      resolver: { resolve: () => new Promise(() => undefined) },
    });

    const result = await fetcher.fetch({
      url: new URL("https://slow.test/"),
      accept: "text/calendar",
      validators: noValidators,
      maxBytes: 1000,
      timeoutMs: 20,
    });

    expect(result).toEqual(failure("timed-out"));
  });
});
