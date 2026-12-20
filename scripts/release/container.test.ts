import { execFileSync, spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SOURCE_BRANDS } from "../check-brand.ts";
import {
  buildArguments,
  composeTag,
  composeTemplate,
  ContainerError,
  containerFolder,
  imageDigestLine,
  imageRepository,
  imageTags,
  parseImageDigest,
  renderCompose,
  repositoryOwner,
} from "./container.ts";

const DIGEST = `sha256:${"ab".repeat(32)}`;
const REPOSITORY = "ghcr.io/owner/nothomealone";

describe("imageTags", () => {
  it.each([
    ["1.4.2", ["1.4.2", "1.4", "1", "latest"]],
    ["0.3.1", ["0.3.1", "0.3", "0", "latest"]],
    ["1.0.0-rc.1", ["1.0.0-rc.1"]],
    ["1.4.0-beta.1", ["1.4.0-beta.1"]],
  ])("tags %s as %j", (version, tags) => {
    expect(imageTags(version)).toEqual(tags);
  });

  it("refuses what isn't a version", () => {
    expect(() => imageTags("1.2")).toThrow(ContainerError);
  });
});

describe("composeTag", () => {
  it.each([
    ["1.4.2", "1"],
    ["2.0.0", "2"],
    ["0.3.1", "0.3"],
    ["1.0.0-rc.1", "1.0.0-rc.1"],
  ])("follows %s with :%s", (version, tag) => {
    expect(composeTag(version)).toBe(tag);
  });
});

describe("imageRepository", () => {
  it("lower-cases the owner", () => {
    expect(imageRepository("Some-Owner")).toBe("ghcr.io/some-owner/nothomealone");
  });

  it.each(["", "-owner", "owner-", "own--er", "own/er", "own er", "a".repeat(40)])(
    "refuses %j",
    (owner) => {
      expect(() => imageRepository(owner)).toThrow(ContainerError);
    },
  );

  it("reads the owner of owner/name", () => {
    expect(repositoryOwner("Owner/repo")).toBe("Owner");
    expect(() => repositoryOwner("owner")).toThrow(ContainerError);
    expect(() => repositoryOwner("owner/repo/extra")).toThrow(ContainerError);
  });
});

describe("renderCompose", () => {
  let template: string;
  let rendered: string;

  beforeAll(async () => {
    template = await readFile(composeTemplate, "utf8");
    rendered = renderCompose(template, `${REPOSITORY}:1`);
  });

  it("writes exactly one image line, leaving no placeholder", () => {
    expect(rendered).not.toContain("@IMAGE@");
    expect(rendered.match(/^\s*image:.*$/gm)).toEqual([`    image: "${REPOSITORY}:1"`]);
  });

  it("has the nothomealone service on the host's network, with the volume and the secret", () => {
    expect(rendered).toMatch(/^services:\n {2}nothomealone:\n/m);
    expect(rendered).toMatch(/^ {4}network_mode: host$/m);
    expect(rendered).toMatch(/^ {6}- nothomealone-data:\/var\/lib\/nothomealone$/m);
    expect(rendered).toMatch(/^ {6}- secret\.key$/m);
    expect(rendered).toMatch(/^secrets:\n {2}secret\.key:\n {4}file: \.\/secret\.key$/m);
    expect(rendered).toMatch(/^ {6}PUBLIC_ORIGIN: \$\{PUBLIC_ORIGIN:\?/m);
  });

  it("documents the backup target, the files folder, UPDATE_CHECK and the update", () => {
    expect(rendered).toMatch(/^ {6}# - \/mnt\/backup\/nothomealone:\/backup-target$/m);
    expect(rendered).toMatch(/^ {6}# - \/mnt\/disk\/nothomealone-files:\/files$/m);
    expect(rendered).toContain("nothomealone files-folder /files");
    expect(rendered).toMatch(/^ {6}UPDATE_CHECK: /m);
    expect(rendered).toContain("false stops every request to GitHub");
    expect(rendered).toContain("docker compose pull && docker compose up -d");
    expect(rendered).toContain("docker compose run --rm nothomealone nothomealone restore");
  });

  it("names no brand the design system was copied from", () => {
    for (const { pattern } of SOURCE_BRANDS) expect(rendered).not.toMatch(pattern);
  });

  it("takes a digest-pinned image", () => {
    expect(renderCompose(template, `${REPOSITORY}@${DIGEST}`)).toContain(
      `image: "${REPOSITORY}@${DIGEST}"`,
    );
  });

  it.each(["no placeholder", "@IMAGE@ and @IMAGE@"])("refuses a template with %j", (text) => {
    expect(() => renderCompose(text, `${REPOSITORY}:1`)).toThrow(ContainerError);
  });

  it.each(["", "Ghcr.io/owner/x:1", `${REPOSITORY}:`, `${REPOSITORY}@sha256:12`, 'x:1"\n'])(
    "refuses the image %j",
    (image) => {
      expect(() => renderCompose(template, image)).toThrow(ContainerError);
    },
  );
});

describe("the image digest", () => {
  it("reads buildx's metadata and reads its own line back", () => {
    const line = imageDigestLine(
      JSON.stringify({ "containerimage.digest": DIGEST, "image.name": REPOSITORY }),
      REPOSITORY,
    );

    expect(line).toBe(`${REPOSITORY}@${DIGEST}\n`);
    expect(parseImageDigest(line)).toEqual({
      repository: REPOSITORY,
      digest: DIGEST,
      reference: `${REPOSITORY}@${DIGEST}`,
    });
  });

  it.each(["not json", "{}", JSON.stringify({ "containerimage.digest": "sha256:12" })])(
    "refuses the metadata %j",
    (metadata) => {
      expect(() => imageDigestLine(metadata, REPOSITORY)).toThrow(ContainerError);
    },
  );

  it.each([
    "",
    `${REPOSITORY}@${DIGEST}`,
    `${REPOSITORY}@${DIGEST}\n\n`,
    ` ${REPOSITORY}@${DIGEST}\n`,
    `${REPOSITORY}:1\n`,
    `${REPOSITORY}@sha256:${"AB".repeat(32)}\n`,
    `${REPOSITORY}@sha512:${"ab".repeat(64)}\n`,
    `Ghcr.io/owner/nothomealone@${DIGEST}\n`,
  ])("refuses image-digest.txt holding %j", (text) => {
    expect(() => parseImageDigest(text)).toThrow(ContainerError);
  });
});

describe("buildArguments", () => {
  const options = {
    release: "/release",
    version: "1.4.2",
    revision: "abc",
    metadataFile: "/work/metadata.json",
  };

  it("pushes both platforms by digest alone, with no tag", () => {
    const args = buildArguments({
      ...options,
      output: { kind: "push", repository: REPOSITORY, source: "https://github.com/owner/repo" },
    });

    expect(args).toContain("release=/release");
    expect(args).toContain("VERSION=1.4.2");
    expect(args).toContain("--provenance=false");
    expect(args[args.indexOf("--platform") + 1]).toBe("linux/amd64,linux/arm64");
    const output = args[args.indexOf("--output") + 1] ?? "";
    expect(output.split(",")).toEqual(
      expect.arrayContaining([
        `name=${REPOSITORY}`,
        "push-by-digest=true",
        "name-canonical=true",
        "push=true",
      ]),
    );
    expect(args).not.toContain("--tag");
  });

  it("loads this machine's platform under the tag", () => {
    const args = buildArguments({ ...options, output: { kind: "load", tag: "nothomealone:t" } });

    expect(args).toEqual(expect.arrayContaining(["--load", "--tag", "nothomealone:t"]));
    expect(args).not.toContain("--platform");
  });
});

describe("the Dockerfile", () => {
  let dockerfile: string;

  beforeAll(async () => {
    dockerfile = await readFile(join(containerFolder, "Dockerfile"), "utf8");
  });

  it("pins every base image by digest", () => {
    const froms = dockerfile.split("\n").filter((line) => line.startsWith("FROM "));

    expect(froms).toHaveLength(2);
    for (const line of froms) expect(line).toMatch(/ [\w./-]+:[\w.-]+@sha256:[0-9a-f]{64}( |$)/);
  });

  it("unpacks the release tarball, with no compile step", () => {
    expect(dockerfile).toContain("COPY --from=release ");
    expect(dockerfile).toContain("--strip-components=1");
    expect(dockerfile).not.toMatch(/pnpm|npm |apt-get/);
  });

  it("runs as uid 10001, as the container install, with the entrypoint and a health check", () => {
    expect(dockerfile).toMatch(/^USER 10001:10001$/m);
    expect(dockerfile).toMatch(/INSTALL_METHOD=container/);
    expect(dockerfile).toMatch(/^ENTRYPOINT \["docker-entrypoint"\]$/m);
    expect(dockerfile).toMatch(/^HEALTHCHECK .*\n.*\/api\/v1\/health/m);
    expect(dockerfile).toMatch(/^VOLUME \/var\/lib\/nothomealone$/m);
    expect(dockerfile).toContain(
      "COPY --chown=0:0 --chmod=0755 docker-entrypoint nothomealone /usr/local/bin/",
    );
  });
});

describe("the entrypoint and the wrapper", () => {
  let root: string;
  let bin: string;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "nothomealone-entrypoint-"));
    bin = join(root, "bin");
    await mkdir(join(root, "node", "bin"), { recursive: true });
    await mkdir(join(root, "server"), { recursive: true });
    await mkdir(bin);
    // A stub Node that prints its working folder and arguments, one per line.
    await writeFile(join(root, "node", "bin", "node"), '#!/bin/sh\nprintf "%s\\n" "$PWD" "$@"\n', {
      mode: 0o755,
    });
    await copyFile(join(containerFolder, "nothomealone"), join(bin, "nothomealone"));
    execFileSync("chmod", ["0755", join(bin, "nothomealone")]);
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  function entrypoint(...args: string[]): string[] {
    return execFileSync("sh", [join(containerFolder, "docker-entrypoint"), ...args], {
      cwd: root,
      encoding: "utf8",
      env: { NOTHOMEALONE_ROOT: root, PATH: `${bin}:/usr/bin:/bin` },
    })
      .trimEnd()
      .split("\n");
  }

  it("starts the server with no arguments", () => {
    expect(entrypoint()).toEqual([join(root, "server"), "--disable-proto=delete", "dist/main.js"]);
  });

  it("runs nothomealone on PATH, which runs the CLI where it was started", () => {
    expect(entrypoint("nothomealone", "setup-link")).toEqual([
      root,
      "--disable-proto=delete",
      join(root, "server", "dist", "cli.js"),
      "setup-link",
    ]);
  });

  it("runs a command name as a nothomealone command", () => {
    expect(entrypoint("restore", "x")).toEqual([
      root,
      "--disable-proto=delete",
      join(root, "server", "dist", "cli.js"),
      "restore",
      "x",
    ]);
  });

  it("answers update with the container's way to update, running nothing", () => {
    const ran = spawnSync("sh", [join(bin, "nothomealone"), "update", "--yes"], {
      cwd: root,
      encoding: "utf8",
      env: { NOTHOMEALONE_ROOT: root, PATH: "/usr/bin:/bin" },
    });
    expect(ran.status).toBe(2);
    expect(ran.stdout).toBe("");
    expect(ran.stderr).toContain("docker compose pull && docker compose up -d");
    expect(ran.stderr).toContain("Nothing changed.");
  });

  it("runs any other program as it is", () => {
    expect(entrypoint("sh", "-c", "echo passed through")).toEqual(["passed through"]);
  });
});
