/**
 * Where a request may go (docs/integrations/webhooks.md#addresses). Outside the home network only
 * `https://` to public addresses; in it, only home addresses, also by `http://`, so what is meant to
 * stay at home does. `own-machine` adds the server itself, where the proxy's own admin address may
 * be too, so only what needs it asks for it.
 */
export type OutgoingReach = "public" | "home-network" | "home-network-or-own-machine";

export interface OutgoingRequest {
  readonly url: URL;
  readonly reach: OutgoingReach;
  readonly method: "GET" | "POST";
  /** By lower-case name; may hold a secret, which goes to the URL's own host only. */
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string;
  /** The most bytes of the answer's body, counted once decompressed. */
  readonly maxBytes: number;
  /** How long everything may take, the body included. */
  readonly timeoutMs: number;
  /** Aborts the request when nobody waits for it any more. */
  readonly signal?: AbortSignal;
}

/** Why there is no answer; never the address or the raw error, which may hold a secret. */
export type OutgoingRequestFailure =
  | "address-not-allowed"
  /** The host has no address, or no connection to it could be made or kept. */
  | "unreachable"
  | "timed-out"
  | "cancelled"
  | "too-large"
  /** A body that can't be decompressed. */
  | "unexpected-answer";

export type OutgoingRequestResult =
  | { readonly kind: "answered"; readonly status: number; readonly body: Buffer }
  | { readonly kind: "failed"; readonly reason: OutgoingRequestFailure };

/** A request whose answer's body nobody needs. */
export type OutgoingStatusRequest = Omit<OutgoingRequest, "maxBytes">;

export type OutgoingStatusResult =
  | {
      readonly kind: "answered";
      readonly status: number;
      /** The answer's `Retry-After` header, as it was sent. */
      readonly retryAfter: string | null;
    }
  | {
      readonly kind: "failed";
      readonly reason: Exclude<OutgoingRequestFailure, "too-large" | "unexpected-answer">;
    };

/** Sends requests to a service an admin named. */
export interface OutgoingRequests {
  /** Never rejects: a failure is a result. Any status is an answer, as no redirect is followed. */
  send(request: OutgoingRequest): Promise<OutgoingRequestResult>;
  /** As `send`, but the answer ends with its headers: its body is never read. */
  sendForStatus(request: OutgoingStatusRequest): Promise<OutgoingStatusResult>;
}
