// The one-line installer, deploy/installer/bootstrap.sh, rendered as a release renders it and run
// against a fake GitHub release served by the curl shim, with the real openssl, tar and sha256sum.
import { spawnSync } from "node:child_process";
import { createHash, sign } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readBootstrapTemplate, renderBootstrap } from "../release/bootstrap.ts";
import { newTestKey, type TestKey } from "../release/test-keys.ts";
import { answer, newSandbox, runScript, shimLog, type Sandbox, type ScriptRun } from "./harness.ts";

const VERSION = "1.2.3";
const NAME = `nothomealone-${VERSION}-linux-x64`;
const OPTIONS = ["--public-origin", "https://home.example.org", "--yes"];
const RELEASES = "owner/repo/releases";
const COMBINED = `web-${VERSION}_mobile-0.4.0`;
const CURL = "curl --proto =https --tlsv1.2";
const LATEST_CALL = `${CURL} -fsS -w %{redirect_url} https://github.com/${RELEASES}/latest`;
const LIST_CALL = `${CURL} -fsSL --max-filesize 16777216 https://api.github.com/repos/${RELEASES}?per_page=100`;

/** A release as GitHub's API lists it, with only the keys the script reads and a few beside. */
interface ListedRelease {
  readonly tag: string;
  readonly draft?: boolean;
  readonly body?: string;
}

function openSsl3OrLater(): boolean {
  const ran = spawnSync("openssl", ["version"], { encoding: "utf8" });
  const major = /^OpenSSL (\d+)\./.exec(ran.stdout ?? "")?.[1];
  return ran.status === 0 && major !== undefined && Number(major) >= 3;
}

const pinned = newTestKey("active");
const backup = newTestKey("backup");
const stranger = newTestKey("active");

function signatureLine(key: TestKey, sums: Buffer | string): string {
  return `ed25519 ${key.id} ${sign(null, Buffer.from(sums), key.privateKey).toString("base64")}\n`;
}

const sha256 = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex");

/** What the release's tarball holds beside its stub installer, by path from the work folder. */
interface TarballOptions {
  /** Paths added to the archive as given, with `-P` so tar keeps `..` in them. */
  readonly extraEntries?: readonly string[];
  /** What the stub installer prints before its argv. */
  readonly says?: string;
}

interface ReleaseOptions {
  readonly tarball?: TarballOptions;
  /** SHA256SUMS.sig for the SHA256SUMS; signed by the pinned key when left out, none when null. */
  readonly signature?: ((sums: string) => string) | null;
  /** The tarball lines SHA256SUMS lists; both architectures' when left out. */
  readonly architectures?: readonly string[];
  /** The release's tag; v1.2.3 when left out. */
  readonly tag?: string;
  /** Whether releases/latest leads to it; true when left out. */
  readonly latest?: boolean;
}

describe.skipIf(!openSsl3OrLater())(
  "the one-line installer (deploy/installer/bootstrap.sh)",
  () => {
    let template: string;
    let sandbox: Sandbox;
    let downloads: string;
    let script: string;

    beforeAll(async () => {
      template = await readBootstrapTemplate();
    });

    beforeEach(() => {
      sandbox = newSandbox();
      downloads = join(sandbox.work, "downloads");
      mkdirSync(join(sandbox.work, "tmp"));
      script = renderScript([pinned, backup]);
    });

    afterEach(() => {
      sandbox.remove();
    });

    function renderScript(keys: readonly TestKey[]): string {
      const file = join(sandbox.work, `install-${keys.length}.sh`);
      writeFileSync(file, renderBootstrap(template, keys, "owner/repo"));
      return file;
    }

    /** Packs the release's tarball with real tar: its one folder and a stub installer. */
    function packTarball(options: TarballOptions = {}): Buffer {
      const staging = join(sandbox.work, "staging");
      rmSync(staging, { recursive: true, force: true });
      mkdirSync(join(staging, NAME, "installer"), { recursive: true });
      writeFileSync(
        join(staging, NAME, "installer/install.sh"),
        `echo "${options.says ?? "installer ran"}: $*"\n`,
        { mode: 0o644 },
      );
      const extra = options.extraEntries ?? [];
      for (const path of extra) writeFileSync(join(staging, path.split("/").at(-1) ?? path), "x\n");
      const archive = join(sandbox.work, "archive.tar.gz");
      const packed = spawnSync("tar", ["-czPf", archive, NAME, ...extra], {
        cwd: staging,
        encoding: "utf8",
      });
      expect(packed.stderr).toBe("");
      return readFileSync(archive);
    }

    function folderOf(path: string): string {
      const folder = join(downloads, RELEASES, path);
      mkdirSync(folder, { recursive: true });
      return folder;
    }

    /** Makes releases/latest redirect to the URL, as GitHub's does to the latest release's tag. */
    function latestLeadsTo(location: string): void {
      folderOf("");
      writeFileSync(join(downloads, RELEASES, "latest.redirect"), location);
    }

    /** Writes GitHub's API list of releases, newest first, as compact JSON or indented. */
    function listReleases(releases: readonly ListedRelease[], indent?: number): void {
      const folder = join(downloads, "repos/owner/repo");
      mkdirSync(folder, { recursive: true });
      const listed = releases.map((release, index) => ({
        url: `https://api.github.com/repos/owner/repo/releases/${index + 1}`,
        id: index + 1,
        author: { login: "owner", id: 1, type: "User" },
        tag_name: release.tag,
        target_commitish: "main",
        name: release.tag,
        draft: release.draft ?? false,
        prerelease: false,
        assets: [{ name: "SHA256SUMS", uploader: { login: "owner" }, state: "uploaded" }],
        body: release.body ?? "",
      }));
      writeFileSync(join(folder, "releases"), JSON.stringify(listed, null, indent));
    }

    /** Publishes release 1.2.3 under its tag, at download/<tag>/, and as the latest. */
    function publish(options: ReleaseOptions = {}): void {
      const tarball = packTarball(options.tarball);
      const otherTarball = Buffer.from("the arm64 tarball");
      const files: Record<string, Buffer> = {
        [`${NAME}.tar.gz`]: tarball,
        [`nothomealone-${VERSION}-linux-arm64.tar.gz`]: otherTarball,
      };
      const architectures = options.architectures ?? ["arm64", "x64"];
      const sums = Object.entries(files)
        .filter(([name]) =>
          architectures.some((architecture) => name.endsWith(`${architecture}.tar.gz`)),
        )
        .map(([name, bytes]) => `${sha256(bytes)}  ${name}\n`)
        .toSorted()
        .join("");
      const signature =
        options.signature === undefined ? signatureLine(pinned, sums) : options.signature?.(sums);
      const tag = options.tag ?? `v${VERSION}`;
      const folder = folderOf(`download/${tag}`);
      for (const [name, bytes] of Object.entries(files)) writeFileSync(join(folder, name), bytes);
      writeFileSync(join(folder, "SHA256SUMS"), sums);
      if (signature !== undefined) writeFileSync(join(folder, "SHA256SUMS.sig"), signature);
      if (options.latest ?? true) latestLeadsTo(`https://github.com/${RELEASES}/tag/${tag}`);
    }

    function install(args: readonly string[], env: Record<string, string> = {}): ScriptRun {
      return runScript(sandbox, script, args, {
        env: { SHIM_DOWNLOADS: downloads, TMPDIR: join(sandbox.work, "tmp"), ...env },
      });
    }

    /** Every curl call, its `-o <file>` left out. */
    const curlCalls = (): string[] =>
      shimLog(sandbox)
        .filter((line) => line.startsWith("curl "))
        .map((line) => line.replace(/ -o \S+/, ""));

    /** Fails the test unless the run stopped with the message and ran no installer. */
    function expectNothingInstalled(ran: ScriptRun, message: string): void {
      expect(ran.stderr).toContain(message);
      expect(ran.stderr).toContain("Nothing was installed.");
      expect(ran.status).toBe(1);
      expect(ran.stdout).not.toContain("installer ran");
      expect(readdirSync(join(sandbox.work, "tmp"))).toEqual([]);
    }

    it("runs the latest release's installer with the options passed through", () => {
      publish();

      const ran = install(OPTIONS);

      expect(ran.stdout).toBe("installer ran: --public-origin https://home.example.org --yes\n");
      expect(ran.stderr).toContain(`${NAME}.tar.gz matches SHA256SUMS`);
      expect(ran.status).toBe(0);
      expect(readdirSync(join(sandbox.work, "tmp"))).toEqual([]);
    });

    it("downloads over HTTPS only, each file capped, all from the latest release's tag", () => {
      publish();

      install(OPTIONS);

      const base = `https://github.com/${RELEASES}/download/v${VERSION}`;
      expect(curlCalls()).toEqual([
        LATEST_CALL,
        `${CURL} -fsSL --max-filesize 16384 ${base}/SHA256SUMS`,
        `${CURL} -fsSL --max-filesize 4096 ${base}/SHA256SUMS.sig`,
        `${CURL} -fsSL --max-filesize 268435456 ${base}/${NAME}.tar.gz`,
      ]);
    });

    it("installs the latest release tagged for both the server and the mobile app", () => {
      publish({ tag: COMBINED });

      const ran = install(OPTIONS);

      expect(ran.stdout).toBe("installer ran: --public-origin https://home.example.org --yes\n");
      expect(ran.status).toBe(0);
      const calls = curlCalls();
      expect(calls[0]).toBe(LATEST_CALL);
      expect(calls.slice(1)).toHaveLength(3);
      for (const call of calls.slice(1)) expect(call).toContain(`/releases/download/${COMBINED}/`);
    });

    it.each([
      ["leads to no tag", `https://github.com/${RELEASES}`],
      ["leads to a tag that isn't a release's", `https://github.com/${RELEASES}/tag/nightly`],
    ])("refuses when releases/latest %s", (_, location) => {
      publish({ latest: false });
      latestLeadsTo(location);

      expectNothingInstalled(install(OPTIONS), "leads to no release's tag");
      expect(curlCalls()).toEqual([LATEST_CALL]);
    });

    it("refuses when releases/latest can't be asked", () => {
      publish({ latest: false });

      expectNothingInstalled(install(OPTIONS), "which release is the latest");
    });

    it("downloads the release --version names, and doesn't pass --version on", () => {
      publish();
      listReleases([{ tag: "v1.2.4" }, { tag: `v${VERSION}` }]);

      const ran = install(["--version", VERSION, "--yes"]);

      expect(ran.stdout).toBe("installer ran: --yes\n");
      expect(ran.status).toBe(0);
      const calls = curlCalls();
      expect(calls[0]).toBe(LIST_CALL);
      expect(calls.slice(1)).toHaveLength(3);
      for (const call of calls.slice(1)) expect(call).toContain(`/releases/download/v${VERSION}/`);
    });

    it.each([[undefined], [2]])(
      "finds --version's newest release among combined tags, in JSON indented by %j",
      (indent) => {
        publish({ tag: `web-${VERSION}_mobile-0.4.1`, latest: false });
        listReleases(
          [
            { tag: `web-${VERSION}_mobile-0.5.0`, draft: true },
            // Release notes that quote a tag aren't a release's tag.
            { tag: "web-1.2.4_mobile-0.4.1", body: `"tag_name": "web-${VERSION}_mobile-9.9.9"` },
            { tag: `web-${VERSION}_mobile-0.4.1` },
            { tag: COMBINED },
            { tag: `v${VERSION}` },
          ],
          indent,
        );

        const ran = install(["--version", VERSION]);

        expect(ran.status).toBe(0);
        const calls = curlCalls();
        expect(calls.slice(1)).toHaveLength(3);
        for (const call of calls.slice(1))
          expect(call).toContain(`/releases/download/web-${VERSION}_mobile-0.4.1/`);
      },
    );

    it.each([
      ["no release of it", [{ tag: "v1.2.4" }, { tag: `web-1.2.4_mobile-${VERSION}` }]],
      ["only a draft", [{ tag: `v${VERSION}`, draft: true }]],
      ["only a tag that isn't a release's", [{ tag: `web-${VERSION}_mobile-0.4` }]],
      [
        "only a longer version",
        [{ tag: `v${VERSION}.1` }, { tag: `web-${VERSION}-rc.1_mobile-0.4.0` }],
      ],
    ])("refuses --version when the list holds %s", (_, releases) => {
      publish({ latest: false });
      listReleases(releases);

      expectNothingInstalled(
        install(["--version", VERSION]),
        `there is no release of version ${VERSION} among the 100 newest`,
      );
      expect(curlCalls()).toEqual([LIST_CALL]);
    });

    it("refuses --version when the releases can't be listed", () => {
      publish();

      expectNothingInstalled(install(["--version", VERSION]), "could not list the releases");
    });

    it("downloads from the tag --tag names, asking nothing first", () => {
      publish({ tag: COMBINED, latest: false });

      const ran = install(["--tag", COMBINED, "--version", VERSION, "--yes"]);

      expect(ran.stdout).toBe("installer ran: --yes\n");
      expect(ran.status).toBe(0);
      const calls = curlCalls();
      expect(calls).toHaveLength(3);
      for (const call of calls) expect(call).toContain(`/releases/download/${COMBINED}/`);
    });

    it("refuses a release --tag names whose SHA256SUMS lists another version than --version", () => {
      publish({ tag: COMBINED, latest: false });

      expectNothingInstalled(
        install(["--tag", COMBINED, "--version", "1.2.4"]),
        `release 1.2.4's SHA256SUMS lists version ${VERSION}`,
      );
    });

    it.each([["latest"], ["../v1.2.3"], ["web-1.2.3_mobile-0.4"]])("refuses --tag %j", (tag) => {
      const ran = install(["--tag", tag]);

      expect(ran.status).toBe(2);
      expect(ran.stderr).toContain("is not a release's tag");
      expect(curlCalls()).toEqual([]);
    });

    it("refuses a release whose SHA256SUMS lists another version than --version", () => {
      publish();
      listReleases([{ tag: "v1.2.4" }, { tag: `v${VERSION}` }]);
      const folder = folderOf("download/v1.2.4");
      for (const name of ["SHA256SUMS", "SHA256SUMS.sig"]) {
        writeFileSync(
          join(folder, name),
          readFileSync(join(folderOf(`download/v${VERSION}`), name)),
        );
      }

      expectNothingInstalled(
        install(["--version", "1.2.4"]),
        `release 1.2.4's SHA256SUMS lists version ${VERSION}`,
      );
    });

    it.each([["1.2"], ["1.2.3; rm -rf /"], ["latest"]])("refuses --version %j", (version) => {
      const ran = install(["--version", version]);

      expect(ran.status).toBe(2);
      expect(ran.stderr).toContain("is not a version such as 1.2.3");
      expect(curlCalls()).toEqual([]);
    });

    it("prints its help and the installer's options", () => {
      const ran = install(["--help"]);

      expect(ran.status).toBe(0);
      expect(ran.stdout).toContain("--version X.Y.Z");
      expect(ran.stdout).toContain("--tag TAG");
      expect(ran.stdout).toContain("--public-origin URL");
      expect(ran.stdout).toContain(
        "https://github.com/owner/repo/releases/latest/download/install.sh",
      );
      expect(curlCalls()).toEqual([]);
    });

    it("refuses a tarball that doesn't match SHA256SUMS", () => {
      publish();
      writeFileSync(
        join(folderOf(`download/v${VERSION}`), `${NAME}.tar.gz`),
        packTarball({ says: "tampered installer ran" }),
      );

      const ran = install(OPTIONS);

      expectNothingInstalled(ran, `${NAME}.tar.gz doesn't match SHA256SUMS`);
      expect(ran.stdout).toBe("");
    });

    it("refuses a release without SHA256SUMS.sig", () => {
      publish({ signature: null });

      expectNothingInstalled(install(OPTIONS), "could not download");
      expect(curlCalls()).toHaveLength(3);
    });

    it("refuses SHA256SUMS signed by keys it doesn't pin only", () => {
      publish({ signature: (sums) => signatureLine(stranger, sums) });

      expectNothingInstalled(install(OPTIONS), "holds no signature by a key this script pins");
    });

    it("skips a line by a key it doesn't pin beside one that verifies", () => {
      publish({ signature: (sums) => signatureLine(stranger, sums) + signatureLine(backup, sums) });

      expect(install(OPTIONS).status).toBe(0);
    });

    it("refuses a pinned key's line that doesn't verify, beside one that does", () => {
      publish({
        signature: (sums) => signatureLine(pinned, sums) + signatureLine(backup, `${sums} `),
      });

      expectNothingInstalled(
        install(OPTIONS),
        `the signature of SHA256SUMS by key ${backup.id} doesn't verify`,
      );
    });

    it("refuses SHA256SUMS changed after it was signed", () => {
      publish();
      const file = join(folderOf(`download/v${VERSION}`), "SHA256SUMS");
      writeFileSync(
        file,
        readFileSync(file, "utf8").replace(/^[0-9a-f]/, (digit) => (digit === "0" ? "1" : "0")),
      );

      expectNothingInstalled(install(OPTIONS), `by key ${pinned.id} doesn't verify`);
    });

    it.each([
      [
        "five lines",
        (sums: string) =>
          [newTestKey(), newTestKey(), newTestKey(), newTestKey(), pinned]
            .map((key) => signatureLine(key, sums))
            .join(""),
      ],
      [
        "another algorithm",
        (sums: string) => signatureLine(pinned, sums).replace("ed25519", "rsa"),
      ],
      ["a short signature", (sums: string) => signatureLine(pinned, sums).replace("==\n", "\n")],
      ["a Windows line end", (sums: string) => signatureLine(pinned, sums).replace("\n", "\r\n")],
      ["no final newline", (sums: string) => signatureLine(pinned, sums).trimEnd()],
      ["the same key twice", (sums: string) => signatureLine(pinned, sums).repeat(2)],
      ["an empty file", () => ""],
    ])("refuses a malformed SHA256SUMS.sig: %s", (_, signature) => {
      publish({ signature });

      expectNothingInstalled(install(OPTIONS), "SHA256SUMS.sig is malformed");
    });

    it("refuses a release with no tarball for this architecture", () => {
      publish({ architectures: ["arm64"] });

      expectNothingInstalled(install(OPTIONS), "the release has no tarball for linux-x64");
    });

    it("refuses a tarball with an entry outside its folder", () => {
      publish({ tarball: { extraEntries: ["evil.sh"] } });

      expectNothingInstalled(install(OPTIONS), `holds "evil.sh", outside its folder ${NAME}/`);
    });

    it("refuses a tarball with a .. in a path", () => {
      publish({ tarball: { extraEntries: [`${NAME}/../evil.sh`] } });

      expectNothingInstalled(install(OPTIONS), `holds an unsafe path: "${NAME}/../evil.sh"`);
    });

    it("refuses to run, downloading nothing, when it pins no key", () => {
      publish();
      script = renderScript([]);

      expectNothingInstalled(install(OPTIONS), "pins no release signing key");
      expect(curlCalls()).toEqual([]);
    });

    it("refuses to run as the template, unrendered", () => {
      publish();
      writeFileSync(script, template);

      expectNothingInstalled(install(OPTIONS), "it is the template");
      expect(curlCalls()).toEqual([]);
    });

    it("refuses to run when not root", () => {
      publish();

      expectNothingInstalled(install(OPTIONS, { SHIM_UID: "1000" }), "run it as root");
      expect(curlCalls()).toEqual([]);
    });

    it("refuses a machine there is no release for", () => {
      publish();

      expectNothingInstalled(install(OPTIONS, { SHIM_MACHINE: "armv7l" }), "armv7l machine");
      expect(curlCalls()).toEqual([]);
    });

    it("downloads the arm64 tarball on an aarch64 machine", () => {
      publish();
      answer(sandbox, "uname", '[[ "${1:-}" == -m ]] && { echo aarch64; exit 0; }');

      const ran = install(OPTIONS);

      // The arm64 stand-in isn't a tarball, but it matches its line and was the one downloaded.
      expect(curlCalls().at(-1)).toContain(`nothomealone-${VERSION}-linux-arm64.tar.gz`);
      expectNothingInstalled(ran, "can't be read");
    });

    it("refuses an openssl older than 3", () => {
      publish();
      const fake = join(sandbox.work, "old-openssl");
      mkdirSync(fake);
      writeFileSync(join(fake, "openssl"), 'echo "OpenSSL 1.1.1w  11 Sep 2023"\n', { mode: 0o755 });
      const path = `${join(sandbox.shims, "bin")}:${fake}:${process.env["PATH"] ?? "/usr/bin:/bin"}`;

      expectNothingInstalled(install(OPTIONS, { PATH: path }), "OpenSSL 3 or later is needed");
      expect(curlCalls()).toEqual([]);
    });
  },
);
