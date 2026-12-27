import { z } from "zod";
import type { OutgoingFetch } from "../../../../platform/outgoing-requests/outgoing-fetch.ts";
import type { ClientMetadata } from "../../domain/assistant-sign-in.ts";
import type { ClientMetadataSource } from "../../ports/client-metadata-source.ts";
import { clientMetadataSchema } from "./client-metadata-schema.ts";

const MAX_DOCUMENT_BYTES = 32 * 1024;
/** The member waits for the page meanwhile. */
const TIMEOUT_MS = 5000;

const metadataDocumentSchema = clientMetadataSchema.extend({ client_id: z.string() });

/** Reads apps' metadata documents with the platform's guarded fetch, as strangers choose the address. */
export class FetchedClientMetadataSource implements ClientMetadataSource {
  readonly #fetch: OutgoingFetch;

  constructor(fetch: OutgoingFetch) {
    this.#fetch = fetch;
  }

  async read(documentUrl: URL): Promise<ClientMetadata | undefined> {
    const url = this.#fetch.fetchableUrl(documentUrl.href);
    if (url === undefined) return undefined;
    const answer = await this.#fetch.fetch({
      url,
      accept: "application/json",
      validators: { etag: null, lastModified: null },
      maxBytes: MAX_DOCUMENT_BYTES,
      timeoutMs: TIMEOUT_MS,
      strangersAddress: true,
    });
    if (answer.kind !== "fetched") return undefined;
    const document = metadataDocumentSchema.safeParse(jsonOf(answer.body));
    return document.success && document.data.client_id === documentUrl.href
      ? document.data
      : undefined;
  }
}

function jsonOf(body: Buffer): unknown {
  try {
    return JSON.parse(body.toString("utf8"));
  } catch {
    return undefined;
  }
}
