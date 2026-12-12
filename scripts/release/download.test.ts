import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadPinned, sha256 } from "./download.ts";

const TARBALL_URL = "https://nodejs.org/dist/v24.24.0/node-v24.24.0-linux-x64.tar.gz";
const PINNED = Buffer.from("the pinned tarball");

/** Stands in for fetch, answering every request with the given bytes. */
function serve(bytes: Buffer) {
  const fetch = vi.fn<() => Promise<Response>>(async () => new Response(new Uint8Array(bytes)));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

describe("downloadPinned", () => {
  let folder: string;
  let file: string;

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "nothomealone-download-"));
    file = join(folder, "node.tar.gz");
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await rm(folder, { recursive: true, force: true });
  });

  it("keeps a download with the pinned hash", async () => {
    serve(PINNED);

    await downloadPinned(TARBALL_URL, file, sha256(PINNED));

    expect(await readFile(file)).toEqual(PINNED);
  });

  it("refuses a download whose hash isn't pinned, and keeps nothing of it", async () => {
    serve(Buffer.from("a tampered tarball"));

    await expect(downloadPinned(TARBALL_URL, file, sha256(PINNED))).rejects.toThrow(
      new RegExp(`but ${sha256(PINNED)} is pinned: refusing it`),
    );
    await expect(readFile(file)).rejects.toThrow(/ENOENT/);
  });

  it("uses a cached copy with the pinned hash without downloading", async () => {
    await writeFile(file, PINNED);
    const fetch = serve(PINNED);

    await downloadPinned(TARBALL_URL, file, sha256(PINNED));

    expect(fetch).not.toHaveBeenCalled();
  });

  it("downloads again over a cached copy whose hash changed", async () => {
    await writeFile(file, "a corrupted copy");
    serve(PINNED);

    await downloadPinned(TARBALL_URL, file, sha256(PINNED));

    expect(await readFile(file)).toEqual(PINNED);
  });
});
