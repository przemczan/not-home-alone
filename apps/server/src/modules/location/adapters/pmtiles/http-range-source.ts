import { setTimeout as sleep } from "node:timers/promises";
import type { RangeResponse, Source } from "pmtiles";
import { MapSourceChanged, MapSourceUnavailable } from "../../domain/errors.ts";

export type Fetch = typeof fetch;

/** The User-Agent of every request to a map build or its catalog. */
export function mapUserAgent(version: string): string {
  return `NotHomeAlone/${version} (+https://github.com/przemczan/nothomealone)`;
}

export interface HttpRangeSourceOptions {
  readonly url: string;
  readonly fetch: Fetch;
  readonly userAgent: string;
  /** Tries per request, the first included. */
  readonly attempts?: number;
  /** The wait before the first retry, doubled for each one after. */
  readonly retryDelayMs?: number;
  /** A request, its body included, that takes longer is tried again. */
  readonly timeoutMs?: number;
}

const DEFAULT_ATTEMPTS = 4;
const DEFAULT_RETRY_DELAY_MS = 500;
const DEFAULT_TIMEOUT_MS = 120_000;

/** Statuses worth another try: the server or something on the way is busy or failing. */
function isTransient(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

/** A failure another try may get past. */
class TransientFailure extends Error {}

/**
 * Range requests to one map build, pinned to the build its first answer came from: the ETag and
 * the archive's size it gave are checked on every answer after (and the ETag sent as `If-Match`
 * when strong), so a build replaced under a running download throws MapSourceChanged rather than
 * mixing two builds. Network and HTTP failures are retried with backoff, then throw
 * MapSourceUnavailable. A server that gives no ETag can't be pinned by it; the size still is.
 */
export class HttpRangeSource implements Source {
  readonly #url: string;
  readonly #fetch: Fetch;
  readonly #userAgent: string;
  readonly #attempts: number;
  readonly #retryDelayMs: number;
  readonly #timeoutMs: number;
  #etag: string | undefined;
  #size: number | undefined;
  #pinned = false;

  constructor(options: HttpRangeSourceOptions) {
    this.#url = options.url;
    this.#fetch = options.fetch;
    this.#userAgent = options.userAgent;
    this.#attempts = options.attempts ?? DEFAULT_ATTEMPTS;
    this.#retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
    this.#timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  getKey(): string {
    return this.#url;
  }

  /** The ETag of the build pinned, once a request was answered. */
  get etag(): string | undefined {
    return this.#etag;
  }

  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    let lastFailure: unknown;
    for (let attempt = 0; attempt < this.#attempts; attempt++) {
      if (attempt > 0) await sleep(this.#retryDelayMs * 2 ** (attempt - 1));
      try {
        return await this.#request(offset, length);
      } catch (error) {
        if (!(error instanceof TransientFailure)) throw error;
        lastFailure = error;
      }
    }
    throw new MapSourceUnavailable(
      `The map build at ${this.#url} can't be read: ${messageOf(lastFailure)}`,
    );
  }

  async #request(offset: number, length: number): Promise<RangeResponse> {
    const headers = new Headers({
      Range: `bytes=${String(offset)}-${String(offset + length - 1)}`,
      "User-Agent": this.#userAgent,
    });
    if (this.#etag !== undefined && !this.#etag.startsWith("W/")) {
      headers.set("If-Match", this.#etag);
    }
    let response: Response;
    let data: ArrayBuffer;
    try {
      response = await this.#fetch(this.#url, {
        headers,
        signal: AbortSignal.timeout(this.#timeoutMs),
      });
      if (response.status === 412) {
        await discard(response);
        throw new MapSourceChanged();
      }
      if (isTransient(response.status)) {
        await discard(response);
        throw new TransientFailure(`HTTP ${String(response.status)}`);
      }
      if (response.status !== 206) {
        await discard(response);
        throw new MapSourceUnavailable(
          `The map build at ${this.#url} can't be read by range: HTTP ${String(response.status)}.`,
        );
      }
      this.#pin(response);
      data = await response.arrayBuffer();
    } catch (error) {
      if (error instanceof MapSourceChanged || error instanceof MapSourceUnavailable) throw error;
      if (error instanceof TransientFailure) throw error;
      throw new TransientFailure(messageOf(error));
    }
    const expected =
      this.#size === undefined ? length : Math.max(0, Math.min(length, this.#size - offset));
    if (data.byteLength !== expected) {
      throw new TransientFailure(
        `${String(data.byteLength)} bytes came of the ${String(expected)} asked for`,
      );
    }
    return { data, ...(this.#etag === undefined ? {} : { etag: this.#etag }) };
  }

  /** Records the build on the first answer; throws MapSourceChanged when a later one differs. */
  #pin(response: Response): void {
    const etag = response.headers.get("ETag") ?? undefined;
    const size = sizeOf(response.headers.get("Content-Range"));
    if (!this.#pinned) {
      this.#pinned = true;
      this.#etag = etag;
      this.#size = size;
      return;
    }
    const etagChanged =
      this.#etag !== undefined && etag !== undefined && strong(etag) !== strong(this.#etag);
    const sizeChanged = this.#size !== undefined && size !== undefined && size !== this.#size;
    if (etagChanged || sizeChanged) throw new MapSourceChanged();
  }
}

/** The archive's whole size, from `Content-Range: bytes a-b/size`. */
function sizeOf(contentRange: string | null): number | undefined {
  const match = /\/(\d+)\s*$/.exec(contentRange ?? "");
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

/** Drops a body not read, so its connection is freed; a body already gone is fine. */
async function discard(response: Response): Promise<void> {
  await response.body?.cancel().catch(() => undefined);
}

function strong(etag: string): string {
  return etag.replace(/^W\//, "");
}

function messageOf(error: unknown): string {
  if (error instanceof Error) {
    const cause = error.cause instanceof Error ? ` (${error.cause.message})` : "";
    return `${error.message}${cause}`;
  }
  return String(error);
}
