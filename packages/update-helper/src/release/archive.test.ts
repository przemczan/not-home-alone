import { execFileSync } from "node:child_process";
import {
  chmod,
  link,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { tar, tarGz, type TarEntry } from "../test-support/tar.ts";
import { readReleaseFile, unpackRelease } from "./archive.ts";
import { ReleaseRefusal } from "./refusal.ts";

const TOP = "nothomealone-1.2.3-linux-x64";

function hasGnuTar(): boolean {
  try {
    return execFileSync("tar", ["--version"], { encoding: "utf8" }).startsWith("tar (GNU tar)");
  } catch {
    return false;
  }
}

async function expectRefused(unpacking: Promise<unknown>, message: RegExp): Promise<void> {
  const error: unknown = await unpacking.then(
    () => undefined,
    (refusal: unknown) => refusal,
  );
  expect(error).toBeInstanceOf(ReleaseRefusal);
  expect(error).toMatchObject({
    reason: "unsafe-archive",
    message: expect.stringMatching(message),
  });
}

async function modeOf(path: string): Promise<number> {
  return (await lstat(path)).mode & 0o7777;
}

describe("unpackRelease", () => {
  let folder: string;
  let tarball: string;
  let destination: string;

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "nothomealone-archive-"));
    tarball = join(folder, `${TOP}.tar.gz`);
    destination = join(folder, "unpacked");
  });

  afterEach(async () => {
    await rm(folder, { recursive: true, force: true });
  });

  async function unpackGzip(gzip: Buffer, maxUnpackedBytes?: number): Promise<string> {
    await writeFile(tarball, gzip);
    await unpackRelease({
      tarball,
      destination,
      topFolder: TOP,
      ...(maxUnpackedBytes === undefined ? {} : { maxUnpackedBytes }),
    });
    return join(destination, TOP);
  }

  function unpack(entries: readonly TarEntry[], maxUnpackedBytes?: number): Promise<string> {
    return unpackGzip(tarGz(entries), maxUnpackedBytes);
  }

  describe("unpacks", () => {
    it("folders, files, in-tree symlinks and hard links, with their modes normalised", async () => {
      const top = await unpack([
        { name: `${TOP}/`, type: "5", mode: 0o700 },
        { name: `${TOP}/VERSION`, content: "1.2.3\n", mode: 0o600 },
        { name: `${TOP}/node/`, type: "5", mode: 0o775 },
        { name: `${TOP}/node/bin/`, type: "5" },
        { name: `${TOP}/node/bin/node`, content: "binary", mode: 0o700 },
        { name: `${TOP}/node/bin/npx`, type: "2", linkName: "../lib/npx-cli.js" },
        { name: `${TOP}/node/bin/self`, type: "2", linkName: "./node" },
        { name: `${TOP}/root`, type: "2", linkName: "." },
        { name: `${TOP}/node/bin/copy`, type: "1", linkName: `${TOP}/node/bin/node` },
      ]);

      expect(await readdir(destination)).toEqual([TOP]);
      expect(await readFile(join(top, "VERSION"), "utf8")).toBe("1.2.3\n");
      expect(await modeOf(top)).toBe(0o755);
      expect(await modeOf(join(top, "VERSION"))).toBe(0o644);
      expect(await modeOf(join(top, "node"))).toBe(0o755);
      expect(await modeOf(join(top, "node/bin/node"))).toBe(0o755);
      expect(await readlink(join(top, "node/bin/npx"))).toBe("../lib/npx-cli.js");
      expect(await readlink(join(top, "root"))).toBe(".");
      expect((await stat(join(top, "node/bin/copy"))).ino).toBe(
        (await stat(join(top, "node/bin/node"))).ino,
      );
    });

    it("makes the folders an entry needs when the tarball lists none", async () => {
      const top = await unpack([{ name: `${TOP}/server/dist/main.js`, content: "main" }]);

      expect(await readFile(join(top, "server/dist/main.js"), "utf8")).toBe("main");
      expect(await modeOf(join(top, "server/dist"))).toBe(0o755);
    });

    it("takes a folder listed after its contents", async () => {
      const top = await unpack([
        { name: `${TOP}/a/file`, content: "x" },
        { name: `${TOP}/a/`, type: "5" },
      ]);

      expect(await readFile(join(top, "a/file"), "utf8")).toBe("x");
    });

    it("long paths and link targets from pax headers, and paths split into the ustar prefix", async () => {
      const deep = `${TOP}/server/node_modules/${"a-long-package-name/".repeat(8)}index.js`;
      const target = `${"a-long-package-name/".repeat(8)}index.js`;
      const top = await unpack([
        { name: "ignored", content: "deep", pax: { path: deep, mtime: "1700000000.5" } },
        {
          name: "ignored-too",
          type: "2",
          pax: { path: `${TOP}/server/node_modules/entry`, linkpath: target },
        },
        { name: "prefixed.js", prefix: `${TOP}/server`, content: "prefixed" },
      ]);

      expect(await readFile(join(destination, deep), "utf8")).toBe("deep");
      expect(await readlink(join(top, "server/node_modules/entry"))).toBe(target);
      expect(await readFile(join(top, "server/prefixed.js"), "utf8")).toBe("prefixed");
    });

    it("the size a pax header gives over the header's own", async () => {
      const top = await unpack([
        { name: `${TOP}/file`, content: "hello", size: 0, pax: { size: "5" } },
        { name: `${TOP}/after`, content: "after" },
      ]);

      expect(await readFile(join(top, "file"), "utf8")).toBe("hello");
      expect(await readFile(join(top, "after"), "utf8")).toBe("after");
    });

    it("a tarball padded with zeros to GNU tar's 10 KiB record", async () => {
      const archive = tar([{ name: `${TOP}/VERSION`, content: "1.2.3\n" }]);
      const record = Buffer.alloc(10 * 1024 - (archive.length % (10 * 1024)));

      const top = await unpackGzip(gzipSync(Buffer.concat([archive, record])));

      expect(await readFile(join(top, "VERSION"), "utf8")).toBe("1.2.3\n");
    });

    it("into a folder that is there and empty", async () => {
      await mkdir(destination);

      await unpack([{ name: `${TOP}/VERSION`, content: "1.2.3\n" }]);

      expect(await readdir(join(destination, TOP))).toEqual(["VERSION"]);
    });

    it.runIf(hasGnuTar())("a tarball GNU tar packs as build-tarball.ts does", async () => {
      const stage = join(folder, "stage", TOP);
      const deep = join(
        stage,
        "server/node_modules/.pnpm",
        "a-package-with-a-long-name@1.0.0".repeat(4),
      );
      await mkdir(deep, { recursive: true });
      await writeFile(join(deep, "index.js"), "deep");
      await mkdir(join(stage, "node/bin"), { recursive: true });
      await writeFile(join(stage, "node/bin/node"), "binary");
      await chmod(join(stage, "node/bin/node"), 0o750);
      await link(join(stage, "node/bin/node"), join(stage, "node/bin/node-again"));
      await symlink("../../server/node_modules", join(stage, "node/bin/modules"));
      execFileSync("tar", [
        "--create",
        "--gzip",
        "--file",
        tarball,
        "--directory",
        join(folder, "stage"),
        "--format=pax",
        "--pax-option=exthdr.name=%d/PaxHeaders/%f,delete=atime,delete=ctime",
        "--owner=0",
        "--group=0",
        "--numeric-owner",
        "--sort=name",
        TOP,
      ]);

      await unpackRelease({ tarball, destination, topFolder: TOP });

      const top = join(destination, TOP);
      const unpackedDeep = join(top, deep.slice(stage.length + 1));
      expect(await readFile(join(unpackedDeep, "index.js"), "utf8")).toBe("deep");
      expect(await modeOf(join(top, "node/bin/node"))).toBe(0o755);
      expect((await stat(join(top, "node/bin/node-again"))).ino).toBe(
        (await stat(join(top, "node/bin/node"))).ino,
      );
      expect(await readlink(join(top, "node/bin/modules"))).toBe("../../server/node_modules");
    });
  });

  describe("refuses", () => {
    it("an entry outside the top folder", async () => {
      await expectRefused(unpack([{ name: "other/file", content: "x" }]), /not under/);
    });

    it("the top folder as a file or a link", async () => {
      await expectRefused(unpack([{ name: TOP, content: "x" }]), /must be a folder/);
      await rm(destination, { recursive: true });
      await expectRefused(unpack([{ name: TOP, type: "2", linkName: "." }]), /must be a folder/);
    });

    it("a .. component", async () => {
      await expectRefused(unpack([{ name: `${TOP}/../escape`, content: "x" }]), /\.\. component/);
    });

    it("a . or empty component", async () => {
      await expectRefused(unpack([{ name: `./${TOP}/file`, content: "x" }]), /component/);
      await rm(destination, { recursive: true });
      await expectRefused(unpack([{ name: `${TOP}//file`, content: "x" }]), /component/);
    });

    it("an absolute name, in the header or in a pax path", async () => {
      await expectRefused(unpack([{ name: `/${TOP}/file`, content: "x" }]), /absolute/);
      await rm(destination, { recursive: true });
      await expectRefused(
        unpack([{ name: `${TOP}/file`, content: "x", pax: { path: "/etc/passwd" } }]),
        /absolute/,
      );
    });

    it("a symlink to an absolute path", async () => {
      await expectRefused(
        unpack([{ name: `${TOP}/link`, type: "2", linkName: "/etc/shadow" }]),
        /absolute path/,
      );
    });

    it("a symlink that climbs out of the top folder", async () => {
      await expectRefused(
        unpack([{ name: `${TOP}/a/link`, type: "2", linkName: "../../escape" }]),
        /outside/,
      );
      await rm(destination, { recursive: true });
      await expectRefused(unpack([{ name: `${TOP}/link`, type: "2", linkName: ".." }]), /outside/);
    });

    it("a symlink with a .. after another component, which could climb through a link", async () => {
      await expectRefused(
        unpack([
          { name: `${TOP}/a/b/up`, type: "2", linkName: "../.." },
          { name: `${TOP}/a/b/escape`, type: "2", linkName: "up/../.." },
        ]),
        /a \.\. after another component/,
      );
    });

    it("an entry written through a symlink the tarball made", async () => {
      await expectRefused(
        unpack([
          { name: `${TOP}/folder/`, type: "5" },
          { name: `${TOP}/link`, type: "2", linkName: "folder" },
          { name: `${TOP}/link/file`, content: "x" },
        ]),
        /goes through the symlink/,
      );
    });

    it("an entry written through a symlink to its own folder", async () => {
      await expectRefused(
        unpack([
          { name: `${TOP}/here`, type: "2", linkName: "." },
          { name: `${TOP}/here/file`, content: "x" },
        ]),
        /goes through the symlink/,
      );
    });

    it("a hard link written through a symlink the tarball made", async () => {
      await expectRefused(
        unpack([
          { name: `${TOP}/file`, content: "x" },
          { name: `${TOP}/folder/`, type: "5" },
          { name: `${TOP}/link`, type: "2", linkName: "folder" },
          { name: `${TOP}/link/hard`, type: "1", linkName: `${TOP}/file` },
        ]),
        /goes through the symlink/,
      );
    });

    it("an entry inside a file", async () => {
      await expectRefused(
        unpack([
          { name: `${TOP}/file`, content: "x" },
          { name: `${TOP}/file/inside`, content: "x" },
        ]),
        /goes through the file/,
      );
    });

    it("a hard link to a file not unpacked before it", async () => {
      await expectRefused(
        unpack([
          { name: `${TOP}/link`, type: "1", linkName: `${TOP}/later` },
          { name: `${TOP}/later`, content: "x" },
        ]),
        /not a file unpacked before it/,
      );
    });

    it("a hard link to a folder or a symlink", async () => {
      await expectRefused(
        unpack([
          { name: `${TOP}/folder/`, type: "5" },
          { name: `${TOP}/link`, type: "1", linkName: `${TOP}/folder` },
        ]),
        /not a file unpacked before it/,
      );
      await rm(destination, { recursive: true });
      await expectRefused(
        unpack([
          { name: `${TOP}/symlink`, type: "2", linkName: "VERSION" },
          { name: `${TOP}/link`, type: "1", linkName: `${TOP}/symlink` },
        ]),
        /not a file unpacked before it/,
      );
    });

    it("a hard link outside the tree", async () => {
      await expectRefused(
        unpack([{ name: `${TOP}/passwd`, type: "1", linkName: "/etc/passwd" }]),
        /absolute/,
      );
      await rm(destination, { recursive: true });
      await expectRefused(
        unpack([{ name: `${TOP}/passwd`, type: "1", linkName: `${TOP}/../../etc/passwd` }]),
        /\.\. component/,
      );
    });

    it.each([
      ["3", "a character device"],
      ["4", "a block device"],
      ["6", "a FIFO"],
      ["g", "a pax global header"],
    ])("an entry of type %s, %s", async (type, kind) => {
      await expectRefused(unpack([{ name: `${TOP}/special`, type }]), new RegExp(kind));
    });

    it("an unknown type, such as GNU's long-name header in a POSIX header", async () => {
      await expectRefused(
        unpack([{ name: `${TOP}/@LongLink`, type: "L", content: `${TOP}/long` }]),
        /unknown type "L"/,
      );
      await rm(destination, { recursive: true });
      await expectRefused(unpack([{ name: `${TOP}/odd`, type: "7" }]), /unknown type "7"/);
    });

    it("a GNU format header", async () => {
      await expectRefused(
        unpack([{ name: `${TOP}/file`, content: "x", magic: "ustar  \0" }]),
        /not a POSIX ustar header/,
      );
    });

    it.each([
      ["setuid", 0o4755, "0"],
      ["setgid", 0o2755, "0"],
      ["sticky", 0o1755, "5"],
    ])("the %s bit", async (_bit, mode, type) => {
      await expectRefused(
        unpack([{ name: `${TOP}/entry`, type, mode }]),
        /setuid, setgid or sticky/,
      );
    });

    it("files that unpack to more than the cap", async () => {
      await expectRefused(
        unpack(
          [
            { name: `${TOP}/a`, content: "12345" },
            { name: `${TOP}/b`, content: "123456" },
          ],
          10,
        ),
        /more than 10 bytes/,
      );
    });

    it("headers that pass the cap, as a gzip bomb of empty entries would", async () => {
      const empty = Array.from({ length: 300 }, (_, index) => ({ name: `${TOP}/empty-${index}` }));

      await expectRefused(unpack(empty, 100_000), /more than 100000 bytes/);
    });

    it("a size over the cap a pax header gives, before reading it", async () => {
      await expectRefused(
        unpack([{ name: `${TOP}/a`, content: "x", pax: { size: String(2 * 1024 ** 3) } }]),
        /more than 1073741824 bytes/,
      );
    });

    it("a tarball with no end", async () => {
      await expectRefused(
        unpackGzip(gzipSync(tar([{ name: `${TOP}/a`, content: "x" }], { end: false }))),
        /ends in the middle/,
      );
    });

    it("a tarball cut in the middle of a file", async () => {
      const whole = tar([{ name: `${TOP}/a`, content: "x".repeat(2000) }]);

      await expectRefused(unpackGzip(gzipSync(whole.subarray(0, 1024))), /ends in the middle/);
    });

    it("a gzip stream cut short", async () => {
      const gzip = tarGz([{ name: `${TOP}/a`, content: "x".repeat(2000) }]);

      await expectRefused(unpackGzip(gzip.subarray(0, gzip.length - 10)), /not a whole gzip/);
    });

    it("bytes after the end that aren't zeros, or more than a record of them", async () => {
      const archive = tar([{ name: `${TOP}/a`, content: "x" }]);

      await expectRefused(
        unpackGzip(gzipSync(Buffer.concat([archive, Buffer.from("garbage")]))),
        /goes on after its end/,
      );
      await rm(destination, { recursive: true });
      await expectRefused(
        unpackGzip(gzipSync(Buffer.concat([archive, Buffer.alloc(65 * 1024)]))),
        /goes on after its end/,
      );
    });

    it("a lone zero block before more entries", async () => {
      const archive = Buffer.concat([
        tar([{ name: `${TOP}/a`, content: "x" }], { end: false }),
        Buffer.alloc(512),
        tar([{ name: `${TOP}/b`, content: "x" }]),
      ]);

      await expectRefused(unpackGzip(gzipSync(archive)), /lone zero block/);
    });

    it("a size field in GNU's base-256 form", async () => {
      const sizeField = Buffer.alloc(12);
      sizeField[0] = 0x80;
      sizeField[11] = 1;

      await expectRefused(
        unpack([{ name: `${TOP}/a`, content: "x", sizeField }]),
        /size is not an octal number/,
      );
    });

    it("a pax header too large to be one the build wrote", async () => {
      await expectRefused(
        unpack([{ name: `${TOP}/a`, content: "x", pax: { comment: "x".repeat(70 * 1024) } }]),
        /pax header is too large/,
      );
    });

    it("a header whose checksum doesn't match", async () => {
      await expectRefused(
        unpack([{ name: `${TOP}/a`, content: "x", corrupt: true }]),
        /checksum doesn't match/,
      );
    });

    it("an entry given twice", async () => {
      await expectRefused(
        unpack([
          { name: `${TOP}/a`, content: "first" },
          { name: `${TOP}/a`, content: "second" },
        ]),
        /twice/,
      );
      expect(await readFile(join(destination, TOP, "a"), "utf8")).toBe("first");
    });

    it("a folder over a file, a link over a file, a file over a link, and a folder twice", async () => {
      const cases: TarEntry[][] = [
        [
          { name: `${TOP}/a`, type: "2", linkName: "b" },
          { name: `${TOP}/a`, content: "x" },
        ],
        [
          { name: `${TOP}/a`, content: "x" },
          { name: `${TOP}/a/`, type: "5" },
        ],
        [
          { name: `${TOP}/a`, content: "x" },
          { name: `${TOP}/a`, type: "2", linkName: "b" },
        ],
        [
          { name: `${TOP}/a/`, type: "5" },
          { name: `${TOP}/a/`, type: "5" },
        ],
      ];
      for (const entries of cases) {
        await rm(destination, { recursive: true, force: true });
        await expectRefused(unpack(entries), /twice/);
      }
    });

    it("a folder or a link with contents", async () => {
      await expectRefused(
        unpack([{ name: `${TOP}/a/`, type: "5", content: "x" }]),
        /has contents, but is not a file/,
      );
    });

    it("a pax header for a sparse file, or out of form", async () => {
      await expectRefused(
        unpack([{ name: `${TOP}/a`, content: "x", pax: { "GNU.sparse.major": "1" } }]),
        /sparse/,
      );
      await rm(destination, { recursive: true });
      const broken = tar([{ name: `${TOP}/a`, content: "x", pax: { path: `${TOP}/a` } }]);
      broken.write("99", 512, "latin1");
      await expectRefused(unpackGzip(gzipSync(broken)), /out of form/);
    });

    it("a pax header at the end of the tarball", async () => {
      const withEnd = tar([{ name: `${TOP}/a`, content: "x", pax: { path: `${TOP}/a` } }]);
      // Keep the pax header and its data, then end the archive.
      const paxOnly = Buffer.concat([withEnd.subarray(0, 1024), Buffer.alloc(1024)]);

      await expectRefused(unpackGzip(gzipSync(paxOnly)), /ends after a pax header/);
    });
  });

  it("won't unpack into a folder that holds anything", async () => {
    await mkdir(destination);
    await writeFile(join(destination, "left-over"), "x");

    await expect(unpack([{ name: `${TOP}/a`, content: "x" }])).rejects.toThrow(
      "must be an empty folder",
    );
  });
});

describe("readReleaseFile", () => {
  const JOURNAL = "server/drizzle/meta/_journal.json";
  let folder: string;
  let tarball: string;

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "nothomealone-archive-"));
    tarball = join(folder, `${TOP}.tar.gz`);
  });

  afterEach(async () => {
    await rm(folder, { recursive: true, force: true });
  });

  async function read(entries: readonly TarEntry[], maxBytes = 1024): Promise<string> {
    await writeFile(tarball, tarGz(entries));
    const contents = await readReleaseFile({ tarball, topFolder: TOP, path: JOURNAL, maxBytes });
    return contents.toString("utf8");
  }

  it("reads the one file, skipping the others", async () => {
    const contents = await read([
      { name: `${TOP}/`, type: "5" },
      { name: `${TOP}/server/main.js`, content: "x".repeat(700) },
      { name: `${TOP}/${JOURNAL}`, content: '{"entries":[]}' },
      { name: `${TOP}/web/index.html`, content: "<html>" },
    ]);

    expect(contents).toBe('{"entries":[]}');
  });

  it("refuses a tarball without the file", async () => {
    await expectRefused(
      read([{ name: `${TOP}/server/main.js`, content: "x" }]),
      /has no .*_journal\.json/,
    );
  });

  it("refuses a file larger than the cap", async () => {
    await expectRefused(
      read([{ name: `${TOP}/${JOURNAL}`, content: "x".repeat(33) }], 32),
      /larger than 32 bytes/,
    );
  });
});
