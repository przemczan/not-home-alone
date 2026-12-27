import { createServer, request as httpRequest, type RequestOptions } from "node:http";
import { expect, it, vi } from "vitest";
import { FakeHostResolver, PUBLIC_TEST_ADDRESS } from "../../test-support/fake-host-resolver.ts";
import { PinnedOutgoingFetch } from "./pinned-outgoing-fetch.ts";

// A stranger's address is always a public one on port 443, which a test can't listen on: its
// connection leads to the local server instead, once every check has passed.
const local = vi.hoisted(() => ({ port: 0 }));
vi.mock("node:https", async (original) => ({
  ...(await original<typeof import("node:https")>()),
  request: ({ path, headers, signal }: RequestOptions, answer: () => void) =>
    httpRequest({ host: "127.0.0.1", port: local.port, path, headers, signal }, answer),
}));

it("never follows a redirect of an address a stranger chose", async () => {
  const paths: (string | undefined)[] = [];
  const server = createServer((request, response) => {
    paths.push(request.url);
    if (request.url === "/moved") response.end("followed");
    else response.writeHead(302, { Location: "/moved" }).end();
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("Not listening on a port");
  local.port = address.port;
  const resolver = new FakeHostResolver();
  resolver.answer("app.example.test", [PUBLIC_TEST_ADDRESS]);
  const fetcher = new PinnedOutgoingFetch({ homeNetworkHosts: [], resolver });
  const request = {
    url: new URL("https://app.example.test/client.json"),
    accept: "application/json",
    validators: { etag: null, lastModified: null },
    maxBytes: 1000,
    timeoutMs: 5000,
  };
  try {
    expect(await fetcher.fetch(request)).toMatchObject({ kind: "fetched" });
    expect(await fetcher.fetch({ ...request, strangersAddress: true })).toEqual({
      kind: "failed",
      reason: "unexpected-answer",
    });
    expect(paths).toEqual(["/client.json", "/moved", "/client.json"]);
  } finally {
    server.close();
  }
});
