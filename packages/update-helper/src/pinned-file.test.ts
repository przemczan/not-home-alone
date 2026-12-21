import { execFileSync } from "node:child_process";
import {
  chmod,
  chown,
  link,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ownerFromPasswd, PinnedFileError, PinnedFolder, type Owner } from "./pinned-file.ts";

const me: Owner = { uid: process.getuid?.() ?? 0 };
const someoneElse: Owner = { uid: me.uid + 1 };

let root: string;
let folder: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "pinned-file-"));
  folder = join(root, "downloads");
  await mkdir(folder, { mode: 0o700 });
  await chmod(folder, 0o700);
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function putFile(name: string, content: string, mode = 0o600): Promise<string> {
  const file = join(folder, name);
  await writeFile(file, content, { mode });
  await chmod(file, mode);
  return file;
}

async function problemOf(attempt: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await attempt();
  } catch (error) {
    if (error instanceof PinnedFileError) return error.problem;
    throw error;
  }
  return undefined;
}

async function copyOut(name: string, maxBytes = 1024, owner = me): Promise<string> {
  const pinned = await PinnedFolder.open(folder, owner);
  try {
    const file = await pinned.openFile(name, maxBytes);
    try {
      const copy = join(root, `copy-of-${name}`);
      await file.copyTo(copy);
      return copy;
    } finally {
      await file.close();
    }
  } finally {
    await pinned.close();
  }
}

describe("PinnedFolder", () => {
  it("copies a 0600 file of the owner's from its 0700 folder into a 0600 copy", async () => {
    await putFile("SHA256SUMS", "sums\n");

    const copy = await copyOut("SHA256SUMS");

    expect(await readFile(copy, "utf8")).toBe("sums\n");
    expect((await stat(copy)).mode & 0o7777).toBe(0o600);
  });

  it("reads a small file into memory", async () => {
    await putFile("update.json", "{}\n");
    const pinned = await PinnedFolder.open(folder, me);
    const file = await pinned.openFile("update.json", 16);

    expect((await file.read()).toString()).toBe("{}\n");
    await file.close();
    await pinned.close();
  });

  it("refuses a missing folder or file as missing", async () => {
    expect(await problemOf(() => PinnedFolder.open(join(root, "nowhere"), me))).toBe("missing");
    expect(await problemOf(() => copyOut("absent"))).toBe("missing");
  });

  it("refuses a folder that is a symbolic link", async () => {
    const linked = join(root, "linked");
    await symlink(folder, linked);

    expect(await problemOf(() => PinnedFolder.open(linked, me))).toBe("unsafe");
  });

  it("refuses a folder that is not mode 0700 or not the owner's", async () => {
    expect(await problemOf(() => PinnedFolder.open(folder, someoneElse))).toBe("unsafe");
    await chmod(folder, 0o750);
    expect(await problemOf(() => PinnedFolder.open(folder, me))).toBe("unsafe");
  });

  it("takes a group-readable folder and file only when asked to, and never a group-writable one", async () => {
    await chmod(folder, 0o750);
    await putFile("built.json", "{}", 0o640);
    const open = () => PinnedFolder.open(folder, me, { groupReadable: true });
    const pinned = await open();
    await (await pinned.openFile("built.json", 16)).close();
    await chmod(join(folder, "built.json"), 0o660);
    expect(await problemOf(() => pinned.openFile("built.json", 16))).toBe("unsafe");
    await pinned.close();

    await chmod(folder, 0o770);
    expect(await problemOf(open)).toBe("unsafe");
  });

  it("refuses a file that is a symbolic link, even to a good file", async () => {
    const target = await putFile("real", "data");
    await symlink(target, join(folder, "SHA256SUMS"));

    expect(await problemOf(() => copyOut("SHA256SUMS"))).toBe("unsafe");
  });

  it("refuses a file with a second hard link", async () => {
    const file = await putFile("SHA256SUMS", "data");
    await link(file, join(folder, "other"));

    expect(await problemOf(() => copyOut("SHA256SUMS"))).toBe("unsafe");
  });

  it("refuses a file that is not mode 0600", async () => {
    await putFile("SHA256SUMS", "data", 0o644);

    expect(await problemOf(() => copyOut("SHA256SUMS"))).toBe("unsafe");
  });

  // A file of another user's in the owner's folder can only be made as root.
  it.runIf(me.uid === 0)("refuses a file that is not the owner's", async () => {
    const file = await putFile("SHA256SUMS", "data");
    await chown(file, 12_345, 12_345);

    expect(await problemOf(() => copyOut("SHA256SUMS"))).toBe("unsafe");
  });

  it("refuses a FIFO without waiting for a writer", async () => {
    execFileSync("mkfifo", ["-m", "0600", join(folder, "SHA256SUMS")]);

    expect(await problemOf(() => copyOut("SHA256SUMS"))).toBe("unsafe");
  });

  it("refuses a file over the cap", async () => {
    await putFile("SHA256SUMS", "x".repeat(33));

    expect(await problemOf(() => copyOut("SHA256SUMS", 32))).toBe("too-large");
  });

  it("refuses a name that is not a plain file name", async () => {
    const pinned = await PinnedFolder.open(folder, me);
    await expect(pinned.openFile("../escape", 10)).rejects.toThrow("not a file name");
    await pinned.close();
  });

  it("keeps reading the folder it pinned after the folder is renamed and replaced", async () => {
    await putFile("SHA256SUMS", "the pinned one");
    const pinned = await PinnedFolder.open(folder, me);
    await rename(folder, join(root, "moved"));
    await mkdir(folder, { mode: 0o700 });
    await putFile("SHA256SUMS", "a swapped one");

    const file = await pinned.openFile("SHA256SUMS", 1024);
    const copy = join(root, "copy");
    await file.copyTo(copy);
    await file.close();
    await pinned.close();

    expect(await readFile(copy, "utf8")).toBe("the pinned one");
  });
});

describe("ownerFromPasswd", () => {
  it("reads the user's uid from a passwd file", async () => {
    const passwd = join(root, "passwd");
    await writeFile(
      passwd,
      "root:x:0:0:root:/root:/bin/bash\nnothomealone:x:997:996::/var/lib/nothomealone:/usr/sbin/nologin\n",
    );

    expect(await ownerFromPasswd(passwd, "nothomealone")).toEqual({ uid: 997 });
    await expect(ownerFromPasswd(passwd, "someone")).rejects.toThrow("has no user someone");
  });
});
