import { TUS_VERSION, UPLOAD_CHUNK_MEDIA_TYPE, UPLOADS_PATH } from "@nothomealone/contracts";
import { ApiProblem, requestHeader, ServerUnreachable, toProblem } from "./client.ts";

/** The most bytes one PATCH sends, so a dropped connection loses one chunk at most. */
export const UPLOAD_CHUNK_MAX_BYTES = 4 * 1024 * 1024;

/** How long to wait before each try again after a network error: three tries, each later. */
export const UPLOAD_RETRY_DELAYS_MS: readonly number[] = [1000, 3000, 9000];

/**
 * The server refused an upload. Besides the problem, it keeps the largest file the server takes,
 * from the `Tus-Max-Size` of an `upload-too-large` answer, so the page can name the limit.
 */
export class UploadProblem extends ApiProblem {
  /** The largest upload the server takes, in bytes; undefined when it didn't say. */
  readonly maxSizeBytes: number | undefined;

  constructor(problem: ApiProblem, maxSizeBytes: number | undefined) {
    super(problem.problem, problem.retryAt);
    this.name = "UploadProblem";
    this.maxSizeBytes = maxSizeBytes;
  }
}

/** The upload was cancelled through its signal; the server was asked to drop it. */
export class UploadAborted extends Error {
  constructor() {
    super("The upload was cancelled.");
    this.name = "UploadAborted";
  }
}

export interface UploadOptions {
  /** Called with the bytes the server holds after each chunk it stores. */
  readonly onProgress?: (bytesSent: number) => void;
  /** Cancels the upload: it stops, the server is asked to drop it, and it fails with `UploadAborted`. */
  readonly signal?: AbortSignal;
}

/** A tus metadata value: the text's UTF-8 bytes in base64. */
function base64Of(text: string): string {
  let binary = "";
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** A byte count from a header, or undefined when it holds none. */
function byteCountOf(value: string | null): number | undefined {
  if (value === null || !/^\d+$/.test(value.trim())) return undefined;
  return Number(value.trim());
}

/**
 * Settles as `work` does, or fails with `UploadAborted` as soon as the signal aborts. Its listener
 * is removed once `work` settles, so a long upload doesn't leave one on the signal per request.
 */
function abortable<T>(work: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (signal === undefined) return work;
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(new UploadAborted());
    };
    signal.addEventListener("abort", onAbort, { once: true });
    if (signal.aborted) onAbort();
    void work.then(resolve, reject).finally(() => {
      signal.removeEventListener("abort", onAbort);
    });
  });
}

/**
 * Sends one request of the upload; a failed one throws as `callRoute` would, a problem as an
 * `UploadProblem`. With a signal, aborting it fails the request at once with `UploadAborted`.
 */
async function send(url: string, init: RequestInit, signal?: AbortSignal): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Tus-Resumable", TUS_VERSION);
  headers.set(requestHeader.name, requestHeader.value);
  let response: Response;
  try {
    const request = fetch(url, {
      ...init,
      headers,
      ...(signal === undefined ? {} : { signal }),
    });
    response = await abortable(request, signal);
  } catch (error) {
    if (error instanceof UploadAborted || signal?.aborted === true) throw new UploadAborted();
    throw new ServerUnreachable({ cause: error });
  }
  if (!response.ok) {
    const problem = await toProblem(response);
    throw new UploadProblem(problem, byteCountOf(response.headers.get("Tus-Max-Size")));
  }
  return response;
}

/** Waits a while, or fails with `UploadAborted` as soon as the signal aborts. */
function pause(ms: number, signal: AbortSignal | undefined): Promise<void> {
  const waited = new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
  return abortable(waited, signal);
}

/** Where an upload stands: how many bytes the server holds, and its file once finished. */
interface Standing {
  readonly offset: number;
  readonly fileId: string | undefined;
}

function standingOf(response: Response, fallbackOffset: number): Standing {
  return {
    offset: byteCountOf(response.headers.get("Upload-Offset")) ?? fallbackOffset,
    fileId: response.headers.get("Upload-File-Id") ?? undefined,
  };
}

/**
 * Uploads a file over tus 1.0.0 (contracts' uploads.ts) and answers the stored file's id, which
 * other routes refer to. One POST creates the upload; PATCHes of 4 MiB at most send its bytes.
 * After a network error it asks the server with HEAD how much it holds and goes on from there,
 * up to three times in a row, each after a longer wait. Aborting the signal stops it and asks the
 * server with DELETE to drop what it holds. A refusal throws an `UploadProblem`, which keeps the
 * problem's type and the server's size limit.
 */
export async function startUpload(file: File, options: UploadOptions = {}): Promise<string> {
  const { onProgress, signal } = options;
  if (signal?.aborted === true) throw new UploadAborted();
  const metadata = [`filename ${base64Of(file.name)}`];
  if (file.type !== "") metadata.push(`filetype ${base64Of(file.type)}`);
  const created = await send(
    UPLOADS_PATH,
    {
      method: "POST",
      headers: { "Upload-Length": String(file.size), "Upload-Metadata": metadata.join(",") },
    },
    signal,
  );
  const location = created.headers.get("Location");
  if (location === null) throw new Error("The server answered no upload location.");

  try {
    return await sendBytes(file, location, onProgress, signal);
  } catch (error) {
    if (error instanceof UploadAborted) {
      // Nobody waits for it: an upload left behind expires on its own.
      void send(location, { method: "DELETE" }).catch(() => undefined);
    }
    throw error;
  }
}

async function sendBytes(
  file: File,
  location: string,
  onProgress: ((bytesSent: number) => void) | undefined,
  signal: AbortSignal | undefined,
): Promise<string> {
  let offset = 0;
  let failures = 0;
  for (;;) {
    let standing: Standing;
    try {
      const chunk = file.slice(offset, offset + UPLOAD_CHUNK_MAX_BYTES);
      const response = await send(
        location,
        {
          method: "PATCH",
          headers: { "Upload-Offset": String(offset), "Content-Type": UPLOAD_CHUNK_MEDIA_TYPE },
          body: chunk,
        },
        signal,
      );
      standing = standingOf(response, offset + chunk.size);
      failures = 0;
    } catch (error) {
      if (!(error instanceof ServerUnreachable)) throw error;
      ({ standing, failures } = await resume(location, offset, failures, error, signal));
    }
    offset = standing.offset;
    onProgress?.(offset);
    if (standing.fileId !== undefined) return standing.fileId;
    if (offset >= file.size) {
      throw new Error("The server answered no file for the upload.");
    }
  }
}

/**
 * After a network error, waits and asks where the upload stands; a failure of that ask counts as
 * another try. Gives up with the last network error after three in a row, and answers how many
 * tries it took so far.
 */
async function resume(
  location: string,
  offset: number,
  failures: number,
  error: ServerUnreachable,
  signal: AbortSignal | undefined,
): Promise<{ readonly standing: Standing; readonly failures: number }> {
  let tries = failures;
  let last = error;
  for (;;) {
    const delay = UPLOAD_RETRY_DELAYS_MS[tries];
    if (delay === undefined) throw last;
    await pause(delay, signal);
    tries += 1;
    try {
      const response = await send(location, { method: "HEAD" }, signal);
      return { standing: standingOf(response, offset), failures: tries };
    } catch (headError) {
      if (!(headError instanceof ServerUnreachable)) throw headError;
      last = headError;
    }
  }
}

/** Uploads a whole file, such as a photo for an avatar, and answers the stored file's id. */
export function uploadFile(file: File): Promise<string> {
  return startUpload(file);
}
