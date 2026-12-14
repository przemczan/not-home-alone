import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkSums, formatSums, parseSums, writeSums } from "./checksums.ts";
import { sha256 } from "./download.ts";

const A = "a".repeat(64);
const B = "b".repeat(64);

function hasSha256sum(): boolean {
  try {
    execFileSync("sha256sum", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

describe("formatSums and parseSums", () => {
  it("write sha256sum's format, sorted by name", () => {
    expect(
      formatSums([
        { name: "openapi-v1.json", sha256: B },
        { name: "nothomealone-1.2.3-linux-x64.tar.gz", sha256: A },
      ]),
    ).toBe(`${A}  nothomealone-1.2.3-linux-x64.tar.gz\n${B}  openapi-v1.json\n`);
  });

  it("read back what they write", () => {
    const sums = [
      { name: "a.tar.gz", sha256: A },
      { name: "b.json", sha256: B },
    ];

    expect(parseSums(formatSums(sums))).toEqual(sums);
  });

  it.each([
    ["an empty file", ""],
    ["no final newline", `${A}  a`],
    ["a blank line", `${A}  a\n\n${B}  b\n`],
    ["a path", `${A}  folder/a\n`],
    ["upper-case hex", `${A.toUpperCase()}  a\n`],
    ["one space", `${A} a\n`],
    ["binary mode", `${A} *a\n`],
    ["CRLF", `${A}  a\r\n`],
    ["a short hash", `${A.slice(1)}  a\n`],
  ])("refuse %s", (_case, text) => {
    expect(() => parseSums(text)).toThrow(/SHA256SUMS/);
  });

  it("refuse a file listed twice", () => {
    expect(() => parseSums(`${A}  a\n${B}  a\n`)).toThrow("SHA256SUMS lists a twice");
  });
});

describe("a release folder's SHA256SUMS", () => {
  let folder: string;

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "nothomealone-sums-"));
    await writeFile(join(folder, "nothomealone-1.2.3-linux-x64.tar.gz"), "the x64 tarball");
    await writeFile(join(folder, "openapi-v1.json"), "{}\n");
    await writeFile(join(folder, "SHA256SUMS.sig"), "an old signature");
  });

  afterEach(async () => {
    await rm(folder, { recursive: true, force: true });
  });

  it("names an unlisted file whose name only starts like SHA256SUMS", async () => {
    const text = await writeSums(folder);
    await writeFile(join(folder, "SHA256SUMS.txt"), "an unsigned extra");

    await expect(checkSums(folder, text)).rejects.toThrow("not listed: SHA256SUMS.txt");
  });

  it("lists every file but SHA256SUMS and its .sig, with its hash", async () => {
    const text = await writeSums(folder);

    expect(text).toBe(
      `${sha256(Buffer.from("the x64 tarball"))}  nothomealone-1.2.3-linux-x64.tar.gz\n` +
        `${sha256(Buffer.from("{}\n"))}  openapi-v1.json\n`,
    );
    await expect(checkSums(folder, text)).resolves.toBeUndefined();
  });

  it.runIf(hasSha256sum())("is what sha256sum writes, and sha256sum -c accepts it", async () => {
    const text = await writeSums(folder);

    expect(
      execFileSync("sha256sum", ["nothomealone-1.2.3-linux-x64.tar.gz", "openapi-v1.json"], {
        cwd: folder,
        encoding: "utf8",
      }),
    ).toBe(text);
    expect(() =>
      execFileSync("sha256sum", ["--check", "--strict", "SHA256SUMS"], { cwd: folder }),
    ).not.toThrow();
  });

  it("names an unlisted, a missing and a changed file", async () => {
    const text = await writeSums(folder);
    await writeFile(join(folder, "install.sh"), "an extra file");
    await rm(join(folder, "nothomealone-1.2.3-linux-x64.tar.gz"));
    await writeFile(join(folder, "openapi-v1.json"), "{ }\n");

    await expect(checkSums(folder, text)).rejects.toThrow(
      /missing: nothomealone-1\.2\.3-linux-x64\.tar\.gz\n {2}changed: openapi-v1\.json\n {2}not listed: install\.sh/,
    );
  });

  it("refuses a folder in the release folder", async () => {
    await mkdir(join(folder, "nested"));

    await expect(writeSums(folder)).rejects.toThrow("may hold files only, not nested");
  });
});
