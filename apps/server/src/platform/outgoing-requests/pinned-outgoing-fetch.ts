import type { IncomingMessage } from "node:http";
import { isHomeNetworkUrl, type HomeNetworkHost } from "./home-network-hosts.ts";
import type {
  FetchValidators,
  OutgoingFetch,
  OutgoingFetchFailure,
  OutgoingFetchRequest,
  OutgoingFetchResult,
} from "./outgoing-fetch.ts";
import { readBody, sendPinned, unlessAborted } from "./pinned-connection.ts";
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

  #send(
    url: URL,
    addresses: ResolvedAddresses,
    accept: string,
    validators: FetchValidators,
    signal: AbortSignal,
  ): Promise<IncomingMessage> {
    return sendPinned({
      url,
      addresses,
      method: "GET",
      headers: {
        accept,
        ...(validators.etag === null ? {} : { "if-none-match": validators.etag }),
        ...(validators.lastModified === null
          ? {}
          : { "if-modified-since": validators.lastModified }),
      },
      signal,
      trustedCertificates: this.#trustedCertificates,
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

function failed(reason: OutgoingFetchFailure): OutgoingFetchResult {
  return { kind: "failed", reason };
}
