import { createHash } from "node:crypto";
import { access, chmod, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { formatBuilt } from "./git/records.ts";
import { readJournal, readStaged, writeJournal } from "./journal.ts";
import { formatRequest, parseStatus, PROTOCOL_FORMAT, type UpdateStatus } from "./protocol.ts";
import { newTestKey } from "./test-support/keys.ts";
import {
  makeHelperRoot,
  NEW_VERSION,
  releaseEntries,
  RUNNING_VERSION,
  writeDownloads,
  writeRequest,
  type DownloadOptions,
  type HelperRoot,
} from "./test-support/helper-root.ts";
import { tarGz, type TarEntry } from "./test-support/tar.ts";
import { verify, type VerifyDependencies } from "./verify.ts";

const NOW = new Date("2026-12-13T10:00:00.000Z");
const me = { uid: process.getuid?.() ?? 0 };

let helper: HelperRoot;
let lines: string[];

beforeEach(async () => {
  helper = await makeHelperRoot();
  lines = [];
});

afterEach(async () => {
  await rm(helper.root, { recursive: true, force: true });
});

function dependencies(overrides: Partial<VerifyDependencies> = {}): VerifyDependencies {
  return {
    paths: helper.paths,
    now: () => NOW,
    serviceUser: () => Promise.resolve(me),
    buildUser: () => Promise.resolve(me),
    freeBytes: () => Promise.resolve(Number.MAX_SAFE_INTEGER),
    log: (line) => lines.push(line),
    ...overrides,
  };
}

async function status(): Promise<UpdateStatus> {
  return parseStatus(await readFile(helper.paths.statusFile, "utf8"));
}

async function exists(path: string): Promise<boolean> {
  return access(path).then(
    () => true,
    () => false,
  );
}

async function expectRefused(
  reason: string,
  overrides: Partial<VerifyDependencies> = {},
): Promise<UpdateStatus> {
  expect(await verify(dependencies(overrides))).toBe(1);
  const written = await status();
  expect(written).toMatchObject({
    requestId: helper.requestId,
    fromVersion: RUNNING_VERSION,
    state: "failed",
    step: "checking",
    reason,
    finishedAt: NOW.toISOString(),
  });
  expect(await exists(helper.paths.stagedFile)).toBe(false);
  return written;
}

async function expectRefusedAndCleared(
  reason: string,
  overrides: Partial<VerifyDependencies> = {},
) {
  const written = await expectRefused(reason, overrides);
  expect(await exists(helper.paths.journalFile)).toBe(false);
  expect(await exists(helper.paths.workFolder)).toBe(false);
  return written;
}

async function requestAndDownloads(options: DownloadOptions = {}): Promise<void> {
  await writeRequest(helper);
  await writeDownloads(helper, options);
}

describe("verify", () => {
  it("stages a signed, newer release: staged.json, the journal at verified, exit 0", async () => {
    await requestAndDownloads();

    expect(await verify(dependencies())).toBe(0);

    const release = join(
      helper.paths.workFolder,
      "release",
      `nothomealone-${NEW_VERSION}-linux-x64`,
    );
    expect(await status()).toMatchObject({
      requestId: helper.requestId,
      fromVersion: RUNNING_VERSION,
      toVersion: NEW_VERSION,
      state: "running",
      step: "checking",
      reason: null,
      finishedAt: null,
    });
    expect(await readJournal(helper.paths)).toEqual({
      format: PROTOCOL_FORMAT,
      phase: "verified",
      requestId: helper.requestId,
      fromVersion: RUNNING_VERSION,
      toVersion: NEW_VERSION,
      release,
      snapshot: null,
      dataTouched: false,
    });
    expect(await readStaged(helper.paths)).toMatchObject({
      requestId: helper.requestId,
      toVersion: NEW_VERSION,
      architecture: "x64",
      keyIds: [helper.key.id],
      release,
    });
    expect((await stat(join(release, "installer/install.sh"))).mode & 0o777).toBe(0o755);
    expect(await exists(join(helper.paths.workFolder, "downloads"))).toBe(false);
    expect((await stat(helper.paths.statusFile)).mode & 0o777).toBe(0o644);
  });

  it("refuses while updates from Settings are switched off", async () => {
    await requestAndDownloads();
    await mkdir(join(helper.paths.switchMarker, ".."), { recursive: true });
    await writeFile(helper.paths.switchMarker, "");

    await expectRefusedAndCleared("switched-off");
  });

  it("refuses as interrupted while another update's journal is unfinished, and leaves it be", async () => {
    await requestAndDownloads();
    const journal = {
      format: PROTOCOL_FORMAT,
      phase: "installing",
      requestId: "00000000-0000-4000-8000-000000000000",
      fromVersion: "1.2.2",
      toVersion: RUNNING_VERSION,
      release: join(helper.paths.workFolder, "release", "earlier"),
      snapshot: "/var/lib/nothomealone/backups/pre-update-1",
      dataTouched: false,
    } as const;
    await writeJournal(helper.paths, journal);
    await mkdir(journal.release, { recursive: true });

    const written = await expectRefused("interrupted");

    expect(written.detail).toContain("update-recover");
    expect(await readJournal(helper.paths)).toEqual(journal);
    expect(await exists(journal.release)).toBe(true);
  });

  it("refuses a request out of form as bad-request, reported against its request id", async () => {
    await writeRequest(
      helper,
      JSON.stringify({ format: 1, requestId: helper.requestId, version: "1.3" }),
    );
    await writeDownloads(helper);

    const written = await expectRefusedAndCleared("bad-request");

    expect(written.toVersion).toBe(RUNNING_VERSION);
  });

  it("writes no status for a request it can't tell the id of, or not the service user's", async () => {
    await writeRequest(helper, "not json");
    expect(await verify(dependencies())).toBe(1);

    await writeRequest(helper);
    expect(
      await verify(dependencies({ serviceUser: () => Promise.resolve({ uid: me.uid + 1 }) })),
    ).toBe(1);

    expect(await exists(helper.paths.statusFile)).toBe(false);
    expect(lines.join("\n")).toContain("not the service user's");
  });

  it("refuses as download-missing without the downloads", async () => {
    await writeRequest(helper);

    await expectRefusedAndCleared("download-missing");
  });

  it("refuses as too-large a download over its cap", async () => {
    const names = await requestAndDownloadsNamed();
    await writeFile(join(helper.paths.downloadsFolder, names.sums), "x".repeat(16 * 1024 + 1));

    await expectRefusedAndCleared("too-large");
  });

  it("refuses as no-space when the state folder can't hold the copy and the release", async () => {
    await requestAndDownloads();

    await expectRefusedAndCleared("no-space", { freeBytes: () => Promise.resolve(1024) });
  });

  it("refuses as no-pinned-keys when the running release pins none", async () => {
    await requestAndDownloads();
    await rm(
      join(helper.paths.installFolder, RUNNING_VERSION, "release-signing-keys", "keys.json"),
    );

    await expectRefusedAndCleared("no-pinned-keys");
  });

  it("refuses as bad-signature a release signed only by keys it doesn't pin", async () => {
    await requestAndDownloads({ signers: [newTestKey(), newTestKey()] });

    await expectRefusedAndCleared("bad-signature");
  });

  it("refuses as bad-signature SHA256SUMS changed after it was signed", async () => {
    const names = await requestAndDownloadsNamed();
    const sums = join(helper.paths.downloadsFolder, names.sums);
    await writeFile(sums, `${"0".repeat(64)}  ${names.tarball}\n`);

    await expectRefusedAndCleared("bad-signature");
  });

  it("refuses as checksum-mismatch a tarball SHA256SUMS lists with another hash", async () => {
    await requestAndDownloads({ listedSha256: "0".repeat(64) });

    await expectRefusedAndCleared("checksum-mismatch");
  });

  it("refuses as not-newer a release that isn't newer than the running one", async () => {
    await writeRequest(
      helper,
      formatRequest({
        format: PROTOCOL_FORMAT,
        requestId: helper.requestId,
        version: RUNNING_VERSION,
      }),
    );
    await writeDownloads(helper, { version: RUNNING_VERSION });

    await expectRefusedAndCleared("not-newer");
  });

  it("refuses as wrong-architecture a release built for another processor", async () => {
    await requestAndDownloads({
      entries: releaseEntries(NEW_VERSION, "x64", { architecture: "arm64" }),
    });

    await expectRefusedAndCleared("wrong-architecture");
  });

  it("refuses as unsafe-archive an entry outside the release's folder", async () => {
    await requestAndDownloads({
      entries: [...releaseEntries(), { name: "etc/cron.d/evil", content: "* * * * * root sh\n" }],
    });

    await expectRefusedAndCleared("unsafe-archive");
  });

  it("refuses as unsafe-archive a release whose VERSION inside isn't the one asked for", async () => {
    await requestAndDownloads({
      entries: releaseEntries(NEW_VERSION, "x64", { version: "1.3.1" }),
    });

    await expectRefusedAndCleared("unsafe-archive");
  });

  it("refuses as unsafe-archive a release without its installer", async () => {
    await requestAndDownloads({
      entries: releaseEntries(NEW_VERSION, "x64", { installer: false }),
    });

    await expectRefusedAndCleared("unsafe-archive");
  });

  it("clears what an earlier, ended run left in work/ before it stages", async () => {
    await requestAndDownloads();
    const leftOver = join(helper.paths.workFolder, "release", "old");
    await mkdir(leftOver, { recursive: true });

    expect(await verify(dependencies())).toBe(0);

    expect(await exists(leftOver)).toBe(false);
  });
});

async function requestAndDownloadsNamed() {
  await writeRequest(helper);
  return writeDownloads(helper);
}

const BRANCH = "feature/lists";
const DEV_VERSION = "1.3.0-dev+abcdef1";
const COMMIT = `abcdef1${"0".repeat(33)}`;
const BUILD_TARBALL = `nothomealone-${DEV_VERSION}-linux-x64.tar.gz`;

interface BuildOptions {
  readonly commit?: string;
  readonly branch?: string;
  /** The hash built.json gives the tarball; its own when left out. */
  readonly sha256?: string;
}

/** config.env in git mode, starting on BRANCH, and the build user's state folder. */
async function gitMode(allowedBranches = ""): Promise<void> {
  await mkdir(join(helper.paths.configFile, ".."), { recursive: true });
  await writeFile(
    helper.paths.configFile,
    `LISTEN_PORT=8080\nNOTHOMEALONE_UPDATE_SOURCE=git\nNOTHOMEALONE_UPDATE_REPOSITORY=https://github.com/owner/repo.git\nNOTHOMEALONE_UPDATE_BRANCH=${BRANCH}\nNOTHOMEALONE_UPDATE_BRANCHES=${allowedBranches}\n`,
  );
  await mkdir(helper.paths.buildFolder, { recursive: true, mode: 0o750 });
  await chmod(helper.paths.buildFolder, 0o750);
}

/** The build user's selected-branch, as its units write it. */
async function selectBranch(branch: string): Promise<void> {
  await writeFile(helper.paths.selectedBranchFile, `${branch}\n`);
  await chmod(helper.paths.selectedBranchFile, 0o640);
}

/** The app's request for DEV_VERSION, and the build of it as the build user leaves it. */
async function requestAndBuild(
  options: BuildOptions = {},
  folder = helper.paths.buildOutFolder,
): Promise<void> {
  await writeRequest(
    helper,
    formatRequest({ format: PROTOCOL_FORMAT, requestId: helper.requestId, version: DEV_VERSION }),
  );
  const top = `nothomealone-${DEV_VERSION}-linux-x64`;
  const entries: TarEntry[] = [
    ...releaseEntries(DEV_VERSION),
    { name: `${top}/COMMIT`, content: `${options.commit ?? COMMIT}\n` },
    { name: `${top}/BRANCH`, content: `${options.branch ?? BRANCH}\n` },
  ];
  const tarball = tarGz(entries);
  const built = formatBuilt({
    commit: COMMIT,
    branch: BRANCH,
    version: DEV_VERSION,
    tarball: BUILD_TARBALL,
    sha256: options.sha256 ?? createHash("sha256").update(tarball).digest("hex"),
  });
  // Group-readable, as the service user reads the output through the build user's group.
  await mkdir(folder, { recursive: true });
  await chmod(folder, 0o750);
  for (const [name, content] of [
    [BUILD_TARBALL, tarball],
    ["built.json", built],
  ] as const) {
    await writeFile(join(folder, name), content);
    await chmod(join(folder, name), 0o640);
  }
}

describe("verify in git mode", () => {
  it("stages the build user's build of the selected branch, with no key", async () => {
    await gitMode();
    await selectBranch(BRANCH);
    await requestAndBuild();

    expect(await verify(dependencies())).toBe(0);

    expect(await readStaged(helper.paths)).toMatchObject({
      toVersion: DEV_VERSION,
      tarball: BUILD_TARBALL,
      keyIds: [],
      release: join(helper.paths.workFolder, "release", `nothomealone-${DEV_VERSION}-linux-x64`),
    });
    expect(await readJournal(helper.paths)).toMatchObject({
      phase: "verified",
      toVersion: DEV_VERSION,
    });
  });

  it("never reads a build from the service user's downloads folder", async () => {
    await gitMode();
    await requestAndBuild({}, helper.paths.downloadsFolder);

    await expectRefusedAndCleared("download-missing");
  });

  it.each([
    ["checksum-mismatch", "a tarball built.json gives another hash", { sha256: "0".repeat(64) }],
    ["unsafe-archive", "a build of another BRANCH inside", { branch: "main" }],
    ["unsafe-archive", "a build whose COMMIT is short", { commit: "abcdef1" }],
  ] as const)("refuses as %s %s", async (reason, _what, options: BuildOptions) => {
    await gitMode();
    await requestAndBuild(options);

    await expectRefusedAndCleared(reason);
  });

  it.each([
    ["another branch is selected", "", "main"],
    ["the selected branch is outside NOTHOMEALONE_UPDATE_BRANCHES", "release/*", BRANCH],
  ])("refuses the build when %s", async (_what, allowedBranches, selected) => {
    await gitMode(allowedBranches);
    await selectBranch(selected);
    await requestAndBuild();

    await expectRefusedAndCleared("unsafe-archive");
  });

  it("refuses as same-commit a build of the commit that runs now", async () => {
    await gitMode();
    await requestAndBuild();
    await writeFile(join(helper.paths.installFolder, RUNNING_VERSION, "COMMIT"), `${COMMIT}\n`);

    await expectRefusedAndCleared("same-commit");
  });

  it("refuses an unsigned build while config.env says release, wherever it lies", async () => {
    await requestAndBuild();
    await requestAndBuild({}, helper.paths.downloadsFolder);

    const written = await expectRefusedAndCleared("bad-request");

    expect(written.detail).toContain("signed releases only");
  });
});
