import { request as httpRequest, type IncomingMessage, type OutgoingHttpHeaders } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { addAbortSignal, pipeline, type Readable, type Transform } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import {
  comparableHostname,
  isHomeNetworkUrl,
  type HomeNetworkHost,
} from "./home-network-hosts.ts";
import type {
  FetchValidators,
  OutgoingFetch,
  OutgoingFetchFailure,
  OutgoingFetchRequest,
  OutgoingFetchResult,
} from "./outgoing-fetch.ts";
import { pinnedLookup } from "./pinned-lookup.ts";
import {
  addressesOf,
  hostnameOf,
  isListedHostAddress,
  isPublicAddress,
  type HostResolver,
  type ResolvedAddresses,
} from "./public-address.ts";

const MAX_REDIRECTS = 5;
const REDIRECT_STATUSES: readonly number[] = [301, 302, 303, 307, 308];
const NO_VALIDATORS: FetchValidators = { etag: null, lastModified: null };

export interface PinnedOutgoingFetchOptions {
  /** The hosts inside the home network an admin listed (`CALENDAR_HOME_NETWORK_HOSTS`). */
  readonly homeNetworkHosts: readonly HomeNetworkHost[];
  readonly resolver: HostResolver;
  /** The certificates trusted instead of the system's; tests' local TLS server. */
  readonly trustedCertificates?: string | undefined;
}

/**
 * The server's {@link OutgoingFetch}: resolves each host itself, checks every address, and connects
 * only to the addresses it checked, so a name that resolves differently a moment later can't lead
 * it elsewhere (docs/calendar/decisions/0014-outside-calendars.md).
 */
export class PinnedOutgoingFetch implements OutgoingFetch {
  readonly #homeNetworkHosts: readonly HomeNetworkHost[];
  readonly #resolver: HostResolver;
  readonly #trustedCertificates: string | undefined;

  constructor(options: PinnedOutgoingFetchOptions) {
    this.#homeNetworkHosts = options.homeNetworkHosts;
    this.#resolver = options.resolver;
    this.#trustedCertificates = options.trustedCertificates;
  }

  fetchableUrl(link: string): URL | undefined {
    const address = link.trim().replace(/^webcal:\/\//i, "https://");
    if (!URL.canParse(address)) return undefined;
    const url = new URL(address);
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
    if (url.username !== "" || url.password !== "") return undefined;
    const isPublicForm = url.protocol === "https:" && url.port === "";
    return isPublicForm || isHomeNetworkUrl(url, this.#homeNetworkHosts) ? url : undefined;
  }

  async fetch(request: OutgoingFetchRequest): Promise<OutgoingFetchResult> {
    const signal = AbortSignal.timeout(request.timeoutMs);
    try {
      return await this.#follow(request, signal);
    } catch {
      // The error itself is dropped, as it may name the address.
      return failed(signal.aborted ? "timed-out" : "unreachable");
    }
  }

  /** Rejects when a connection fails or the time is up. */
  async #follow(request: OutgoingFetchRequest, signal: AbortSignal): Promise<OutgoingFetchResult> {
    const isStrangers = request.strangersAddress === true;
    let link = request.url.href;
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
      const url = this.fetchableUrl(link);
      if (url === undefined) return failed("address-not-allowed");
      const addresses = await unlessAborted(addressesOf(hostnameOf(url), this.#resolver), signal);
      if (addresses === null) return failed("unreachable");
      if (!this.#mayConnect(url, addresses, isStrangers)) return failed("address-not-allowed");

      const isOwnOrigin = url.origin === request.url.origin;
      const validators = isOwnOrigin ? request.validators : NO_VALIDATORS;
      const response = await this.#send(url, addresses, request.accept, validators, signal);
      try {
        const status = response.statusCode ?? 0;
        if (!REDIRECT_STATUSES.includes(status)) {
          return await resultOf(response, status, {
            validators,
            isOwnOrigin,
            maxBytes: request.maxBytes,
            signal,
          });
        }
        if (isStrangers) return failed("unexpected-answer");
        const { location } = response.headers;
        if (location === undefined || !URL.canParse(location, url.href)) {
          return failed("unexpected-answer");
        }
        link = new URL(location, url).href;
      } finally {
        // Whatever is left of the body is never read, however large it is.
        response.destroy();
      }
    }
    return failed("too-many-redirects");
  }

  /** One address refused refuses all: which one a connection would use is the attacker's choice. */
  #mayConnect(url: URL, addresses: ResolvedAddresses, isStrangers: boolean): boolean {
    const isHomeNetwork = isHomeNetworkUrl(url, this.#homeNetworkHosts);
    if (isHomeNetwork && isStrangers) return false;
    const isAllowed = isHomeNetwork ? isListedHostAddress : isPublicAddress;
    return addresses.every(({ address }) => isAllowed(address));
  }

  /** The response, its body unread; the TLS name and `Host` are the URL's host. */
  #send(
    url: URL,
    addresses: ResolvedAddresses,
    accept: string,
    validators: FetchValidators,
    signal: AbortSignal,
  ): Promise<IncomingMessage> {
    const headers: OutgoingHttpHeaders = {
      accept,
      "accept-encoding": "gzip, br, deflate",
      // Neither the version nor the instance's address, which would tell a stranger's server both.
      "user-agent": "NotHomeAlone",
      ...(validators.etag === null ? {} : { "if-none-match": validators.etag }),
      ...(validators.lastModified === null ? {} : { "if-modified-since": validators.lastModified }),
    };
    const options = {
      host: hostnameOf(url),
      ...(url.port === "" ? {} : { port: Number(url.port) }),
      path: `${url.pathname}${url.search}`,
      headers,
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
                ...(this.#trustedCertificates === undefined
                  ? {}
                  : { ca: this.#trustedCertificates }),
              },
              resolve,
            );
      outgoing.on("error", reject);
      outgoing.end();
    });
  }
}

interface AnswerContext {
  /** What this very request sent. */
  readonly validators: FetchValidators;
  /** Whether the origin of the URL first asked for answered. */
  readonly isOwnOrigin: boolean;
  readonly maxBytes: number;
  readonly signal: AbortSignal;
}

async function resultOf(
  response: IncomingMessage,
  status: number,
  { validators, isOwnOrigin, maxBytes, signal }: AnswerContext,
): Promise<OutgoingFetchResult> {
  switch (status) {
    case 200: {
      const body = await readBody(response, maxBytes, signal);
      if (!Buffer.isBuffer(body)) return failed(body);
      const { etag, "last-modified": lastModified } = response.headers;
      return {
        kind: "fetched",
        body,
        validators: isOwnOrigin
          ? { etag: etag ?? null, lastModified: lastModified ?? null }
          : NO_VALIDATORS,
      };
    }
    case 304:
      // Unasked for, it says nothing about a file the caller has.
      return validators.etag === null && validators.lastModified === null
        ? failed("unexpected-answer")
        : { kind: "not-modified" };
    case 401:
    case 403:
      return failed("access-denied");
    case 404:
    case 410:
      return failed("not-found");
    default:
      return failed("unexpected-answer");
  }
}

/** The decompressed body, or why there is none; rejects when the connection drops or time is up. */
async function readBody(
  response: IncomingMessage,
  maxBytes: number,
  signal: AbortSignal,
): Promise<Buffer | OutgoingFetchFailure> {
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
function unlessAborted<Outcome>(work: Promise<Outcome>, signal: AbortSignal): Promise<Outcome> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    signal.addEventListener("abort", () => reject(new Error("Out of time")), { once: true });
    work.then(resolve, reject);
  });
}

function failed(reason: OutgoingFetchFailure): OutgoingFetchResult {
  return { kind: "failed", reason };
}
