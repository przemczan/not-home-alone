import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createServer, type Server } from "node:https";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { sendPinnedRequest, type PinnedRequest } from "./pinned-request.ts";

const tls = "../../../../test-fixtures/tls/";
const cert = readFileSync(
  fileURLToPath(new URL(`${tls}push-service.crt`, import.meta.url)),
  "utf8",
);
const key = readFileSync(fileURLToPath(new URL(`${tls}push-service.key`, import.meta.url)), "utf8");

const loopback = { address: "127.0.0.1", family: 4 } as const;

let server: Server | null = null;

afterEach(async () => {
  const closing = server;
  server = null;
  if (closing === null) return;
  closing.closeAllConnections();
  await new Promise<void>((done) => closing.close(() => done()));
});

async function listen(
  handler: (request: IncomingMessage, response: ServerResponse) => void,
): Promise<number> {
  const created = createServer({ key, cert }, handler);
  server = created;
  await new Promise<void>((ready) => created.listen(0, "127.0.0.1", ready));
  const address = created.address();
  if (address === null || typeof address === "string") throw new Error("Not listening on a port");
  return address.port;
}

function pinned(
  host: string,
  port: number,
  extra: { timeoutMs?: number; addresses?: PinnedRequest["addresses"] } = {},
): PinnedRequest {
  return {
    url: new URL(`https://${host}:${String(port)}/push/abc`),
    addresses: extra.addresses ?? [loopback],
    method: "POST",
    headers: { TTL: "60" },
    body: Buffer.from("hello"),
    timeoutMs: extra.timeoutMs ?? 5000,
    trustedCertificates: cert,
  };
}

describe("sendPinnedRequest", () => {
  it("connects to the pinned address with the URL's host, and sends the request", async () => {
    const seen: { host: unknown; method: unknown; url: unknown; ttl: unknown; body: string }[] = [];
    const port = await listen((request, response) => {
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer) => chunks.push(chunk));
      request.on("end", () => {
        seen.push({
          host: request.headers.host,
          method: request.method,
          url: request.url,
          ttl: request.headers["ttl"],
          body: Buffer.concat(chunks).toString(),
        });
        response.writeHead(201).end();
      });
    });

    const status = await sendPinnedRequest(pinned("push.example.test", port));

    expect(status).toBe(201);
    expect(seen).toEqual([
      {
        host: `push.example.test:${String(port)}`,
        method: "POST",
        url: "/push/abc",
        ttl: "60",
        body: "hello",
      },
    ]);
  });

  it("falls back to the next pinned address when one refuses the connection", async () => {
    const port = await listen((_request, response) => {
      response.writeHead(201).end();
    });

    // Nothing listens on 127.0.0.2, which Linux routes to this machine as it does 127.0.0.1.
    const status = await sendPinnedRequest(
      pinned("push.example.test", port, {
        addresses: [{ address: "127.0.0.2", family: 4 }, loopback],
      }),
    );

    expect(status).toBe(201);
  });

  it("answers a redirect's status without following it", async () => {
    let requests = 0;
    const port = await listen((_request, response) => {
      requests += 1;
      response.writeHead(301, { Location: "/elsewhere" }).end();
    });

    const status = await sendPinnedRequest(pinned("push.example.test", port));

    expect(status).toBe(301);
    expect(requests).toBe(1);
  });

  it("answers the status without reading the body", async () => {
    let closedBeforeEnd = new Promise<boolean>(() => undefined);
    const port = await listen((_request, response) => {
      closedBeforeEnd = new Promise((resolve) => {
        response.on("close", () => resolve(!response.writableEnded));
      });
      response.writeHead(200);
      response.write("x".repeat(1024));
      // Never ends: only the client closing it ends this response.
    });

    const status = await sendPinnedRequest(pinned("push.example.test", port));

    expect(status).toBe(200);
    await expect(closedBeforeEnd).resolves.toBe(true);
  });

  it("rejects when the push service doesn't answer in time", async () => {
    const port = await listen(() => undefined);

    await expect(
      sendPinnedRequest(pinned("push.example.test", port, { timeoutMs: 100 })),
    ).rejects.toThrow("No answer within 100 ms");
  });

  it("rejects when the certificate is for another name than the URL's host", async () => {
    let requests = 0;
    const port = await listen((_request, response) => {
      requests += 1;
      response.writeHead(200).end();
    });

    await expect(sendPinnedRequest(pinned("other.example.test", port))).rejects.toThrow(
      /does not match certificate's altnames/,
    );
    expect(requests).toBe(0);
  });
});
