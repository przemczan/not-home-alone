import { request as httpRequest, type IncomingMessage, type OutgoingHttpHeaders } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { addAbortSignal, pipeline, type Readable, type Transform } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import { comparableHostname } from "./home-network-hosts.ts";
import { pinnedLookup } from "./pinned-lookup.ts";
import { hostnameOf, type ResolvedAddresses } from "./public-address.ts";

export interface PinnedRequest {
  readonly url: URL;
  /** The only addresses connected to, which the caller has checked. */
  readonly addresses: ResolvedAddresses;
  readonly method: "GET" | "POST";
  readonly headers: OutgoingHttpHeaders;
  readonly body?: string | undefined;
  readonly signal: AbortSignal;
  /** The certificates trusted instead of the system's; tests' local TLS server. */
  readonly trustedCertificates: string | undefined;
}

/**
 * Sends a request to addresses already checked, and answers the response with its body unread and
 * no redirect followed; the TLS name and `Host` are the URL's host.
 */
export function sendPinned(request: PinnedRequest): Promise<IncomingMessage> {
  const { url, addresses, method, body, signal, trustedCertificates } = request;
  const options = {
    host: hostnameOf(url),
    ...(url.port === "" ? {} : { port: Number(url.port) }),
    path: `${url.pathname}${url.search}`,
    method,
    headers: {
      "accept-encoding": "gzip, br, deflate",
      // Neither the version nor the instance's address, which would tell a stranger's server both.
      "user-agent": "NotHomeAlone",
      ...request.headers,
    },
    lookup: pinnedLookup(addresses),
    // A pooled connection could have been made to another address.
    agent: false,
    signal,
  } as const;
  return new Promise((resolve, reject) => {
    const tlsName = comparableHostname(url);
    const outgoing =
      url.protocol === "http:"
        ? httpRequest(options, resolve)
        : httpsRequest(
            {
              ...options,
              // A TLS name is a host name; an IP address's certificate is checked against it.
              ...(isIP(tlsName) === 0 ? { servername: tlsName } : {}),
              ...(trustedCertificates === undefined ? {} : { ca: trustedCertificates }),
            },
            resolve,
          );
    outgoing.on("error", reject);
    // An answer that switches protocols (101) ends with neither a response nor an error, and out of
    // the signal's reach. After a response this does nothing.
    outgoing.on("close", () => {
      reject(new Error("The connection closed without an answer"));
    });
    outgoing.end(body);
  });
}

/** The decompressed body, or why there is none; rejects when the connection drops or time is up. */
export async function readBody(
  response: IncomingMessage,
  maxBytes: number,
  signal: AbortSignal,
): Promise<Buffer | "unexpected-answer" | "too-large"> {
  const encoding = response.headers["content-encoding"]?.trim().toLowerCase() ?? "";
  let body: Readable = response;
  let isCorrupt = false;
  if (encoding !== "" && encoding !== "identity") {
    const decompressor = decompressorFor(encoding);
    if (decompressor === undefined) return "unexpected-answer";
    let hasDropped = false;
    response.once("error", () => {
      hasDropped = true;
    });
    // A dropped connection fails the decompressor too, but only after the response.
    decompressor.once("error", () => {
      isCorrupt = !hasDropped;
    });
    // Each failure is seen by the loop below; the pipeline only ends one stream with the other.
    body = pipeline(response, decompressor, () => undefined);
  }
  addAbortSignal(signal, body);
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    // Stops reading, and so decompressing, at the first chunk over the limit.
    for await (const chunk of body as AsyncIterable<Buffer>) {
      size += chunk.length;
      if (size > maxBytes) return "too-large";
      chunks.push(chunk);
    }
  } catch (error) {
    if (isCorrupt && !signal.aborted) return "unexpected-answer";
    throw error;
  }
  return Buffer.concat(chunks, size);
}

function decompressorFor(encoding: string): Transform | undefined {
  switch (encoding) {
    case "gzip":
    case "x-gzip":
      return createGunzip();
    case "br":
      return createBrotliDecompress();
    case "deflate":
      return createInflate();
    default:
      return undefined;
  }
}

/** The work's outcome, or a rejection once aborted: a DNS lookup itself can't be stopped. */
export function unlessAborted<Outcome>(
  work: Promise<Outcome>,
  signal: AbortSignal,
): Promise<Outcome> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    signal.addEventListener("abort", () => reject(new Error("Out of time")), { once: true });
    work.then(resolve, reject);
  });
}
