import type {
  OutgoingReach,
  OutgoingRequest,
  OutgoingRequestFailure,
  OutgoingRequestResult,
  OutgoingRequests,
} from "./outgoing-request.ts";
import { readBody, sendPinned, unlessAborted } from "./pinned-connection.ts";
import {
  addressesOf,
  hostnameOf,
  isHomeNetworkAddress,
  isLoopbackAddress,
  isPublicAddress,
  type HostResolver,
  type ResolvedAddresses,
} from "./public-address.ts";

export interface PinnedOutgoingRequestsOptions {
  readonly resolver: HostResolver;
  /** The certificates trusted instead of the system's; tests' local TLS server. */
  readonly trustedCertificates?: string | undefined;
}

/**
 * The server's {@link OutgoingRequests}: resolves the host itself and connects only to the
 * addresses it checked, so a name that resolves differently a moment later can't lead it elsewhere.
 */
export class PinnedOutgoingRequests implements OutgoingRequests {
  readonly #resolver: HostResolver;
  readonly #trustedCertificates: string | undefined;

  constructor(options: PinnedOutgoingRequestsOptions) {
    this.#resolver = options.resolver;
    this.#trustedCertificates = options.trustedCertificates;
  }

  async send(request: OutgoingRequest): Promise<OutgoingRequestResult> {
    const timeout = AbortSignal.timeout(request.timeoutMs);
    const signal =
      request.signal === undefined ? timeout : AbortSignal.any([timeout, request.signal]);
    try {
      return await this.#send(request, signal);
    } catch {
      // The error itself is dropped, as it may name the address.
      if (request.signal?.aborted === true) return failed("cancelled");
      return failed(timeout.aborted ? "timed-out" : "unreachable");
    }
  }

  /** Rejects when the connection fails, the time is up or the caller aborts. */
  async #send(request: OutgoingRequest, signal: AbortSignal): Promise<OutgoingRequestResult> {
    const { url, reach } = request;
    if (!isSchemeAllowed(url, reach)) return failed("address-not-allowed");
    const resolved = await unlessAborted(addressesOf(hostnameOf(url), this.#resolver), signal);
    if (resolved === null) return failed("unreachable");
    const addresses = allowedAddresses(resolved, reach);
    if (addresses === null) return failed("address-not-allowed");

    const response = await sendPinned({
      url,
      addresses,
      method: request.method,
      headers: request.headers,
      body: request.body,
      signal,
      trustedCertificates: this.#trustedCertificates,
    });
    try {
      const body = await readBody(response, request.maxBytes, signal);
      return Buffer.isBuffer(body)
        ? { kind: "answered", status: response.statusCode ?? 0, body }
        : failed(body);
    } finally {
      // Whatever is left of the body is never read, however large it is.
      response.destroy();
    }
  }
}

function isSchemeAllowed(url: URL, reach: OutgoingReach): boolean {
  return url.protocol === "https:" || (url.protocol === "http:" && reach !== "public");
}

/**
 * The addresses to connect to, or null when the host may not be reached. Outside the home network
 * one refused address refuses all, as which one is used would be the name's owner's choice. In it,
 * a device often has a public IPv6 address beside its home one, so only the home ones are kept.
 */
function allowedAddresses(
  resolved: ResolvedAddresses,
  reach: OutgoingReach,
): ResolvedAddresses | null {
  if (reach === "public") {
    return resolved.every(({ address }) => isPublicAddress(address)) ? resolved : null;
  }
  const [first, ...others] = resolved.filter(
    ({ address }) =>
      isHomeNetworkAddress(address) ||
      (reach === "home-network-or-own-machine" && isLoopbackAddress(address)),
  );
  return first === undefined ? null : [first, ...others];
}

function failed(reason: OutgoingRequestFailure): OutgoingRequestResult {
  return { kind: "failed", reason };
}
