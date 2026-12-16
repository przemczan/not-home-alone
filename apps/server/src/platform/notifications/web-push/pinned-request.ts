import { request } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import type { OutgoingHttpHeaders } from "node:http";
import { hostnameOf, type ResolvedAddress } from "./public-address.ts";

/** A request to a push service, at an address resolved and checked before. */
export interface PinnedRequest {
  readonly url: URL;
  /**
   * The addresses the request may connect to, tried in order, whatever the host name resolves to
   * by then; at least one.
   */
  readonly addresses: readonly [ResolvedAddress, ...ResolvedAddress[]];
  readonly method: string;
  readonly headers: OutgoingHttpHeaders;
  readonly body: Buffer | null;
  /** How long the whole request may take, connecting included. */
  readonly timeoutMs: number;
  /** The certificates trusted instead of the system's; tests' local TLS server. */
  readonly trustedCertificates?: string | undefined;
}

/**
 * Sends the request to one of its pinned addresses and answers the response's status, without
 * following a redirect or reading the body (docs/notifications/decisions/0008-mobile-app-push.md).
 * The TLS name and `Host` stay the URL's host, so the certificate is checked as for any request.
 * Rejects when the request fails or times out.
 */
export function sendPinnedRequest(pinned: PinnedRequest): Promise<number> {
  const { url, addresses } = pinned;
  const hostname = hostnameOf(url);
  // Every checked address, so a connection falls back to the next as it would after a lookup.
  const lookup: LookupFunction = (_hostname, options, callback) => {
    if (options.all === true) {
      callback(null, [...addresses]);
    } else {
      callback(null, addresses[0].address, addresses[0].family);
    }
  };
  const timeout = AbortSignal.timeout(pinned.timeoutMs);
  return new Promise((resolve, reject) => {
    const outgoing = request(
      {
        method: pinned.method,
        host: hostname,
        ...(url.port === "" ? {} : { port: Number(url.port) }),
        // A TLS name is a host name; an IP endpoint's certificate is checked against its address.
        ...(isIP(hostname) === 0 ? { servername: hostname } : {}),
        path: `${url.pathname}${url.search}`,
        headers: pinned.headers,
        lookup,
        // A pooled connection could have been made to another address.
        agent: false,
        signal: timeout,
        ...(pinned.trustedCertificates === undefined ? {} : { ca: pinned.trustedCertificates }),
      },
      (response) => {
        // Only the status matters: the body is never read, however large it is.
        response.destroy();
        resolve(response.statusCode ?? 0);
      },
    );
    outgoing.on("error", (error) => {
      // The abort's own error says only "aborted"; the failed push's reason should say why.
      reject(
        timeout.aborted
          ? new Error(`No answer within ${String(pinned.timeoutMs)} ms`, { cause: error })
          : error,
      );
    });
    outgoing.end(pinned.body ?? undefined);
  });
}
