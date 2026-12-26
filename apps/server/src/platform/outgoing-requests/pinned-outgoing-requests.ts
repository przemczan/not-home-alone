import type { IncomingMessage } from "node:http";
import type {
  OutgoingReach,
  OutgoingRequest,
  OutgoingRequestFailure,
  OutgoingRequestResult,
  OutgoingRequests,
  OutgoingStatusRequest,
  OutgoingStatusResult,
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

/** Why no answer came, whatever would have been read of it. */
type FailedBeforeAnswer = Extract<OutgoingStatusResult, { readonly kind: "failed" }>;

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

  send(request: OutgoingRequest): Promise<OutgoingRequestResult> {
    return this.#answer(request, async (response, signal) => {
      const body = await readBody(response, request.maxBytes, signal);
      return Buffer.isBuffer(body)
        ? { kind: "answered", status: response.statusCode ?? 0, body }
        : failed(body);
    });
  }

  sendForStatus(request: OutgoingStatusRequest): Promise<OutgoingStatusResult> {
    return this.#answer(request, ({ statusCode, headers }) =>
      Promise.resolve({
        kind: "answered",
        status: statusCode ?? 0,
        retryAfter: headers["retry-after"] ?? null,
      }),
    );
  }

  /** What `read` makes of the response, or why there is none; never rejects. */
  async #answer<Result>(
    request: OutgoingStatusRequest,
    read: (response: IncomingMessage, signal: AbortSignal) => Promise<Result>,
  ): Promise<Result | FailedBeforeAnswer> {
    const timeout = AbortSignal.timeout(request.timeoutMs);
    const signal =
      request.signal === undefined ? timeout : AbortSignal.any([timeout, request.signal]);
    try {
      const response = await this.#respond(request, signal);
      if (typeof response === "string") return failed(response);
      try {
        return await read(response, signal);
      } finally {
        // Whatever is left of the body is never read, however large it is.
        response.destroy();
      }
    } catch {
      // The error itself is dropped, as it may name the address.
      if (request.signal?.aborted === true) return failed("cancelled");
      return failed(timeout.aborted ? "timed-out" : "unreachable");
    }
  }

  /** The response, or why the request may not be sent; rejects as the connection fails or aborts. */
  async #respond(
    { url, reach, method, headers, body }: OutgoingStatusRequest,
    signal: AbortSignal,
  ): Promise<IncomingMessage | "address-not-allowed" | "unreachable"> {
    if (!isSchemeAllowed(url, reach)) return "address-not-allowed";
    const resolved = await unlessAborted(addressesOf(hostnameOf(url), this.#resolver), signal);
    if (resolved === null) return "unreachable";
    const addresses = allowedAddresses(resolved, reach);
    if (addresses === null) return "address-not-allowed";
    return sendPinned({
      url,
      addresses,
      method,
      headers,
      body,
      signal,
      trustedCertificates: this.#trustedCertificates,
    });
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

function failed<Reason extends OutgoingRequestFailure>(
  reason: Reason,
): { readonly kind: "failed"; readonly reason: Reason } {
  return { kind: "failed", reason };
}
