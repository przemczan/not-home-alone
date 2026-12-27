import { expect, it } from "vitest";
import type {
  OutgoingFetchRequest,
  OutgoingFetchResult,
} from "../../../../platform/outgoing-requests/outgoing-fetch.ts";
import { FetchedClientMetadataSource } from "./fetched-client-metadata-source.ts";

const ADDRESS = "https://assistant.example.test/client.json";
const DOCUMENT = { client_id: ADDRESS, client_name: "Claude", redirect_uris: ["https://a.test/"] };

function read(answer: OutgoingFetchResult, requests: OutgoingFetchRequest[] = []) {
  const source = new FetchedClientMetadataSource({
    fetchableUrl: (link) => new URL(link),
    fetch: (request) => {
      requests.push(request);
      return Promise.resolve(answer);
    },
  });
  return source.read(new URL(ADDRESS));
}

function fetched(body: string): OutgoingFetchResult {
  const validators = { etag: null, lastModified: null };
  return { kind: "fetched", body: Buffer.from(body), validators };
}

it("reads an app's document as from an address a stranger chose", async () => {
  const requests: OutgoingFetchRequest[] = [];
  expect(await read(fetched(JSON.stringify(DOCUMENT)), requests)).toMatchObject(DOCUMENT);
  expect(requests).toMatchObject([{ strangersAddress: true }]);
});

it.each<[string, OutgoingFetchResult]>([
  ["of another address", fetched(JSON.stringify({ ...DOCUMENT, client_id: `${ADDRESS}?a` }))],
  ["without its address", fetched(JSON.stringify({ redirect_uris: DOCUMENT.redirect_uris }))],
  ["that isn't JSON", fetched("<html>")],
  ["that can't be fetched", { kind: "failed", reason: "unreachable" }],
])("refuses a document %s", async (_what, answer) => {
  expect(await read(answer)).toBeUndefined();
});
