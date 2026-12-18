import { randomUUID } from "node:crypto";
import { chmod, mkdir, open, readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import {
  checkSignedRelease,
  loadPinnedKeys,
  RELEASE_FILE_CAPS,
  ReleaseRefusal,
  releaseFileNames,
  sha256OfFile,
} from "@nothomealone/update-helper";

/** Redirects followed at most per file: GitHub sends a release asset on to its storage once. */
const MAX_REDIRECTS = 5;

/** A download that sends nothing for this long is given up. */
export const DOWNLOAD_IDLE_TIMEOUT_MS = 60_000;

const REDIRECT_STATUSES: ReadonlySet<number> = new Set([301, 302, 303, 307, 308]);

export type Fetch = typeof fetch;

export interface ReleaseDownload {
  /** `owner/name` on GitHub. */
  readonly repository: string;
  readonly version: string;
  /** The tag the release is published under, as GitHub named it to the release check. */
  readonly tag: string;
  readonly architecture: string;
  /** The service user's downloads folder, which the helper reads the files from. */
  readonly folder: string;
  /** The running release's pinned keys, which the download must be signed with. */
  readonly keysFolder: string;
  readonly fetch: Fetch;
  /** Aborts the download, such as when the server stops. */
  readonly signal: AbortSignal;
  readonly idleTimeoutMs?: number;
}

/**
 * Where the release page serves a file, under the release's own tag: a release carrying the
 * Android app too is tagged `web-X.Y.Z_mobile-X.Y.Z`, so the tag can't be made from the version.
 */
export function releaseFileUrl(repository: string, tag: string, name: string): URL {
  return new URL(
    `https://github.com/${repository}/releases/download/${encodeURIComponent(tag)}/${name}`,
  );
}

/**
 * Downloads a release's SHA256SUMS, its signatures and its tarball into `folder`, each 0600 and
 * within the size caps verify holds them to, then checks them with the running release's keys, so
 * a bad download fails before the helper starts. Throws a {@link ReleaseRefusal}; nothing of the
 * download is left behind then.
 */
export async function downloadRelease(download: ReleaseDownload): Promise<void> {
  const names = releaseFileNames(download.version, download.architecture);
  const keys = await loadPinnedKeys(download.keysFolder);
  await mkdir(download.folder, { recursive: true, mode: 0o700 });
  await chmod(download.folder, 0o700);
  const files = [
    { name: names.sums, cap: RELEASE_FILE_CAPS.sums },
    { name: names.signatures, cap: RELEASE_FILE_CAPS.signatures },
    { name: names.tarball, cap: RELEASE_FILE_CAPS.tarball },
  ];
  try {
    for (const file of files) {
      await downloadFile(
        download,
        releaseFileUrl(download.repository, download.tag, file.name),
        join(download.folder, file.name),
        file.cap,
      );
    }
    checkSignedRelease(
      {
        sums: await readFile(join(download.folder, names.sums)),
        signatures: await readFile(join(download.folder, names.signatures)),
        tarballName: names.tarball,
        tarballSha256: await sha256OfFile(join(download.folder, names.tarball)),
      },
      keys,
    );
  } catch (error) {
    await Promise.all(
      files.map(async (file) => rm(join(download.folder, file.name), { force: true })),
    );
    throw error;
  }
}

/** Follows redirects over https alone, then streams the body to a partial file and renames it. */
async function downloadFile(
  download: ReleaseDownload,
  start: URL,
  target: string,
  cap: number,
): Promise<void> {
  let url = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (url.protocol !== "https:") {
      throw new ReleaseRefusal("download-missing", `Refused a download over ${url.protocol}`);
    }
    const idle = new IdleTimer(download.idleTimeoutMs ?? DOWNLOAD_IDLE_TIMEOUT_MS, download.signal);
    try {
      const response = await fetchOrRefuse(download, url, idle);
      if (REDIRECT_STATUSES.has(response.status)) {
        await response.body?.cancel();
        url = nextUrl(response, url);
        continue;
      }
      if (!response.ok || response.body === null) {
        await response.body?.cancel();
        throw new ReleaseRefusal(
          "download-missing",
          `${url.pathname} answered ${String(response.status)}`,
        );
      }
      const declared = Number(response.headers.get("content-length") ?? Number.NaN);
      if (declared > cap) {
        await response.body.cancel();
        throw new ReleaseRefusal("too-large", `${url.pathname} is over ${String(cap)} bytes`);
      }
      await writeBody(response.body, target, cap, idle);
      return;
    } finally {
      idle.clear();
    }
  }
  throw new ReleaseRefusal("download-missing", `More than ${String(MAX_REDIRECTS)} redirects`);
}

async function fetchOrRefuse(download: ReleaseDownload, url: URL, idle: IdleTimer) {
  try {
    return await download.fetch(url, {
      redirect: "manual",
      signal: idle.signal,
      headers: { accept: "application/octet-stream" },
    });
  } catch (error) {
    throw new ReleaseRefusal(
      "download-missing",
      `${url.host} couldn't be reached: ${String(error)}`,
    );
  }
}

function nextUrl(response: Response, from: URL): URL {
  const location = response.headers.get("location");
  if (location === null || !URL.canParse(location, from.href)) {
    throw new ReleaseRefusal("download-missing", "A redirect named no valid location");
  }
  return new URL(location, from);
}

/** Writes the body to `.partial-*` (0600) beside `target`, then renames it; removes it on failure. */
async function writeBody(
  body: ReadableStream<Uint8Array>,
  target: string,
  cap: number,
  idle: IdleTimer,
): Promise<void> {
  const partial = join(target, "..", `.partial-${randomUUID()}`);
  const handle = await open(partial, "wx", 0o600);
  let written = 0;
  try {
    const reader = body.getReader();
    try {
      for (;;) {
        idle.restart();
        const chunk = await idle.race(reader.read());
        if (chunk.done) break;
        written += chunk.value.byteLength;
        if (written > cap)
          throw new ReleaseRefusal("too-large", `The file is over ${String(cap)} bytes`);
        await handle.write(chunk.value);
      }
    } finally {
      await reader.cancel().catch(() => undefined);
    }
    await handle.sync();
    await handle.close();
    await rename(partial, target);
  } catch (error) {
    await handle.close().catch(() => undefined);
    await rm(partial, { force: true });
    if (error instanceof ReleaseRefusal) throw error;
    if (isNoSpace(error)) throw new ReleaseRefusal("no-space", "The data volume is full");
    throw new ReleaseRefusal("download-missing", `The download broke off: ${String(error)}`);
  }
}

function isNoSpace(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOSPC";
}

/** Gives a download up once it sends nothing for `timeoutMs`, or once `parent` aborts. */
class IdleTimer {
  readonly #controller = new AbortController();
  readonly #timeoutMs: number;
  #timer: NodeJS.Timeout | undefined;
  /** Aborted by either the idle timeout or the parent. */
  readonly signal: AbortSignal;

  constructor(timeoutMs: number, parent: AbortSignal) {
    this.#timeoutMs = timeoutMs;
    this.signal = AbortSignal.any([parent, this.#controller.signal]);
    this.restart();
  }

  restart(): void {
    this.clear();
    this.#timer = setTimeout(() => {
      this.#controller.abort(new Error("The download sent nothing for too long"));
    }, this.#timeoutMs);
  }

  clear(): void {
    clearTimeout(this.#timer);
  }

  /** The read, or a rejection once the timer fires or the parent aborts first. */
  async race<T>(read: Promise<T>): Promise<T> {
    const { signal } = this;
    signal.throwIfAborted();
    const aborted = Promise.withResolvers<never>();
    const onAbort = (): void => {
      aborted.reject(signal.reason instanceof Error ? signal.reason : new Error("Aborted"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    try {
      return await Promise.race([read, aborted.promise]);
    } finally {
      signal.removeEventListener("abort", onAbort);
    }
  }
}
