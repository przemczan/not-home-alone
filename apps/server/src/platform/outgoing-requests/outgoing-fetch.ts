/** Why a fetch failed; never the address or the raw error, which may hold a secret link. */
export type OutgoingFetchFailure =
  /** The URL, or a redirect's, isn't one the server fetches, or its host has an address it refuses. */
  | "address-not-allowed"
  /** The host has no address, or no connection to it could be made or kept. */
  | "unreachable"
  | "timed-out"
  | "too-many-redirects"
  /** 401 or 403. */
  | "access-denied"
  /** 404 or 410. */
  | "not-found"
  /** Any other status, or a body that can't be decompressed. */
  | "unexpected-answer"
  | "too-large";

/** What an earlier fetch of the same URL answered, to ask only whether the file changed since. */
export interface FetchValidators {
  readonly etag: string | null;
  readonly lastModified: string | null;
}

export interface OutgoingFetchRequest {
  /** One `fetchableUrl` answered. */
  readonly url: URL;
  /** The `Accept` header. */
  readonly accept: string;
  /** Sent to the URL's own host only, never to another one it redirects to. */
  readonly validators: FetchValidators;
  /** The most bytes of the body, counted once decompressed. */
  readonly maxBytes: number;
  /** How long everything may take, redirects and the body included. */
  readonly timeoutMs: number;
  /**
   * For an address a stranger chose: refuses the home network hosts an admin listed for members'
   * links, and answers a redirect as `unexpected-answer` instead of following it.
   */
  readonly strangersAddress?: true;
}

export type OutgoingFetchResult =
  | {
      readonly kind: "fetched";
      readonly body: Buffer;
      /** None when another host than the URL's own answered, as they are never sent to it. */
      readonly validators: FetchValidators;
    }
  | { readonly kind: "not-modified" }
  | { readonly kind: "failed"; readonly reason: OutgoingFetchFailure };

/**
 * Fetches a file from an address a member typed, without letting them aim the server inside a
 * network (docs/calendar/decisions/0014-outside-calendars.md): only public addresses, or the home
 * network hosts an admin listed, and each redirect checked as the first address is.
 */
export interface OutgoingFetch {
  /**
   * The URL a typed link names, `webcal://` read as `https://`, or undefined when the server
   * doesn't fetch it, whatever its host resolves to.
   */
  fetchableUrl(link: string): URL | undefined;
  /** Never rejects: a failure is a result. */
  fetch(request: OutgoingFetchRequest): Promise<OutgoingFetchResult>;
}
