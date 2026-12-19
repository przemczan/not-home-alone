import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RELEASE_FILE_CAPS, ReleaseRefusal, releaseFileNames } from "@nothomealone/update-helper";
import { afterEach, describe, expect, it } from "vitest";
import {
  makeSigningKey,
  signedRelease,
  writePinnedKeys,
  type ReleaseFiles,
  type TestSigningKey,
} from "../../test-support/signed-release.ts";
import { urlOf } from "../../test-support/update-machine.ts";
import {
  downloadRelease,
  releaseFileUrl,
  type Fetch,
  type ReleaseDownload,
} from "./release-download.ts";

const repository = "family-apps/nothomealone";
const version = "1.3.0";
const tag = "web-1.3.0_mobile-0.4.0";
const architecture = "x64";
const names = releaseFileNames(version, architecture);

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  await Promise.all(cleanups.splice(0).map(async (cleanup) => cleanup()));
});

interface Fixture {
  readonly key: TestSigningKey;
  readonly download: (fetch: Fetch, more?: Partial<ReleaseDownload>) => Promise<void>;
  readonly folder: string;
  /** Every URL fetched, in order. */
  readonly fetched: string[];
}

async function fixture(): Promise<Fixture> {
  const root = await mkdtemp(join(tmpdir(), "nothomealone-download-"));
  cleanups.push(() => rm(root, { recursive: true, force: true }));
  const key = makeSigningKey();
  const keysFolder = join(root, "release-signing-keys");
  await writePinnedKeys(keysFolder, [key]);
  const folder = join(root, "updates");
  const fetched: string[] = [];
  return {
    key,
    folder,
    fetched,
    download: (fetch, more = {}) =>
      downloadRelease({
        repository,
        version,
        tag,
        architecture,
        folder,
        keysFolder,
        fetch: async (input, init) => {
          fetched.push(urlOf(input));
          return fetch(input, init);
        },
        signal: new AbortController().signal,
        ...more,
      }),
  };
}

/** GitHub's release page: each file redirects once to its storage, which serves it. */
function githubServing(files: ReleaseFiles): Fetch {
  return async (input) => {
    const url = new URL(urlOf(input));
    const name = url.pathname.split("/").at(-1) ?? "";
    const body = files.get(name);
    if (body === undefined) return new Response("Not Found", { status: 404 });
    if (url.host === "github.com") {
      return new Response(null, {
        status: 302,
        headers: { location: `https://objects.githubusercontent.com/assets/${name}` },
      });
    }
    return new Response(body, { status: 200, headers: { "content-length": String(body.length) } });
  };
}

async function refusalOf(promise: Promise<unknown>): Promise<ReleaseRefusal> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ReleaseRefusal) return error;
    throw error;
  }
  throw new Error("The download was not refused");
}

async function filesIn(folder: string): Promise<string[]> {
  try {
    return (await readdir(folder)).toSorted();
  } catch {
    return [];
  }
}

describe("releaseFileUrl", () => {
  it.each([
    ["web-1.3.0_mobile-0.4.0", "web-1.3.0_mobile-0.4.0"],
    ["v1.3.0", "v1.3.0"],
  ])("names the release page's download under the tag %s", (releaseTag, path) => {
    expect(releaseFileUrl(repository, releaseTag, names.sums).href).toBe(
      `https://github.com/family-apps/nothomealone/releases/download/${path}/SHA256SUMS`,
    );
  });
});

describe("downloadRelease", () => {
  it("downloads the three files 0600 into a 0700 folder, following the redirect", async () => {
    const { key, download, folder, fetched } = await fixture();
    const files = signedRelease(version, architecture, key);

    await download(githubServing(files));

    expect((await stat(folder)).mode & 0o777).toBe(0o700);
    expect(await filesIn(folder)).toEqual([names.sums, names.signatures, names.tarball].toSorted());
    for (const [name, body] of files) {
      expect(await readFile(join(folder, name))).toEqual(body);
      expect((await stat(join(folder, name))).mode & 0o777).toBe(0o600);
    }
    expect(fetched).toEqual(
      [names.sums, names.signatures, names.tarball].flatMap((name) => [
        `https://github.com/${repository}/releases/download/${tag}/${name}`,
        `https://objects.githubusercontent.com/assets/${name}`,
      ]),
    );
  });

  it("refuses a redirect to http and leaves nothing", async () => {
    const { key, download, folder } = await fixture();
    const serving = githubServing(signedRelease(version, architecture, key));
    const refusal = await refusalOf(
      download(async (input, init) => {
        const response = await serving(input, init);
        const location = response.headers.get("location");
        return location === null
          ? response
          : new Response(null, {
              status: 302,
              headers: { location: location.replace("https:", "http:") },
            });
      }),
    );

    expect(refusal.reason).toBe("download-missing");
    expect(refusal.message).toContain("http:");
    expect(await filesIn(folder)).toEqual([]);
  });

  it("refuses more than 5 redirects", async () => {
    const { download, fetched } = await fixture();
    let hop = 0;
    const refusal = await refusalOf(
      download(async () => {
        hop += 1;
        return new Response(null, {
          status: 301,
          headers: { location: `https://objects.githubusercontent.com/${String(hop)}` },
        });
      }),
    );

    expect(refusal.reason).toBe("download-missing");
    expect(fetched).toHaveLength(6);
  });

  it("refuses a file declared over its cap before reading it", async () => {
    const { key, download, folder } = await fixture();
    const serving = githubServing(signedRelease(version, architecture, key));
    const refusal = await refusalOf(
      download(async (input, init) => {
        const response = await serving(input, init);
        if (response.status !== 200) return response;
        return new Response("x", {
          headers: { "content-length": String(RELEASE_FILE_CAPS.sums + 1) },
        });
      }),
    );

    expect(refusal.reason).toBe("too-large");
    expect(await filesIn(folder)).toEqual([]);
  });

  it("refuses a file that sends more than its cap, leaving no partial file", async () => {
    const { key, download, folder } = await fixture();
    const files = new Map(signedRelease(version, architecture, key));
    files.set(names.signatures, Buffer.alloc(RELEASE_FILE_CAPS.signatures + 1, "a"));
    const serving = githubServing(files);
    const refusal = await refusalOf(
      download(async (input, init) => {
        const response = await serving(input, init);
        // No length declared: the cap holds as the bytes arrive.
        return response.status === 200 ? new Response(response.body) : response;
      }),
    );

    expect(refusal.reason).toBe("too-large");
    expect(await filesIn(folder)).toEqual([]);
  });

  it("refuses a tarball that doesn't match SHA256SUMS", async () => {
    const { key, download, folder } = await fixture();
    const files = new Map(signedRelease(version, architecture, key));
    files.set(names.tarball, Buffer.from("something else"));

    const refusal = await refusalOf(download(githubServing(files)));

    expect(refusal.reason).toBe("checksum-mismatch");
    expect(await filesIn(folder)).toEqual([]);
  });

  it("refuses SHA256SUMS signed by a key the running release doesn't pin", async () => {
    const { download, folder } = await fixture();

    const refusal = await refusalOf(
      download(githubServing(signedRelease(version, architecture, makeSigningKey()))),
    );

    expect(refusal.reason).toBe("bad-signature");
    expect(await filesIn(folder)).toEqual([]);
  });

  it("refuses a release the page doesn't have", async () => {
    const { download, folder } = await fixture();

    const refusal = await refusalOf(download(githubServing(new Map())));

    expect(refusal.reason).toBe("download-missing");
    expect(await filesIn(folder)).toEqual([]);
  });

  it("refuses before downloading when the running release pins no key", async () => {
    const { key, download, fetched } = await fixture();

    const refusal = await refusalOf(
      download(githubServing(signedRelease(version, architecture, key)), {
        keysFolder: join(tmpdir(), "nothomealone-no-such-folder"),
      }),
    );

    expect(refusal.reason).toBe("no-pinned-keys");
    expect(fetched).toEqual([]);
  });

  it("gives up a download that sends nothing for too long", async () => {
    const { download, folder } = await fixture();
    const silent = new ReadableStream<Uint8Array>({
      start: () => undefined,
    });

    const refusal = await refusalOf(
      download(async () => new Response(silent), { idleTimeoutMs: 20 }),
    );

    expect(refusal.reason).toBe("download-missing");
    expect(refusal.message).toContain("nothing for too long");
    expect(await filesIn(folder)).toEqual([]);
  });
});
