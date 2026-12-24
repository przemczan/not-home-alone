import { describe, expect, it } from "vitest";
import {
  actionLines,
  job as jobOf,
  nodeScripts,
  packageImports,
  PINNED_ACTION,
  readWorkflow,
} from "./workflow-text.ts";

const workflow = await readWorkflow("release.yml");

const job = (name: string): string => jobOf(workflow, name);

/** The jobs a job needs, as its `needs:` lists them. */
function needsOf(name: string): string[] {
  const needs = /^ {4}needs:\s*(\[[^\]]*\]|[\w-]+)$/m.exec(job(name))?.[1] ?? "";
  return needs
    .replace(/[[\]]/g, "")
    .split(",")
    .map((need) => need.trim())
    .filter((need) => need !== "");
}

/** A job's `if:`, folded onto one line. */
function conditionOf(name: string): string {
  const condition = /^ {4}if: (?:>-\n((?: {6}.+\n)+)|(.+)\n)/m.exec(job(name));
  return (condition?.[1] ?? condition?.[2] ?? "").replace(/\s+/g, " ").trim();
}

/** The secrets a workflow names, each once. */
function secretNames(text: string): string[] {
  return [
    ...new Set([...text.matchAll(/secrets\.(\w+)/g)].map(([, name = ""]) => name)),
  ].toSorted();
}

const SIGNING_SECRETS = [
  "MOBILE_KEYSTORE_BASE64",
  "MOBILE_KEY_ALIAS",
  "MOBILE_KEY_PASSWORD",
  "MOBILE_STORE_PASSWORD",
  "RELEASE_SIGNING_KEY",
  "RELEASE_SIGNING_KEY_PREVIOUS",
];

describe("the release workflow", () => {
  it("runs only by hand, with a dry run that is on by default and optional store changelogs", () => {
    expect(workflow).toMatch(/^on:\n {2}workflow_dispatch:\n {4}inputs:\n {6}dry_run:\n/m);
    expect(workflow).not.toMatch(
      /^ {2}(push|pull_request|pull_request_target|release|schedule|workflow_run):/m,
    );
    expect(workflow).toMatch(/^ {6}dry_run:\n(?: {8}.+\n)*? {8}type: boolean\n {8}default: true$/m);
    for (const language of ["en", "pl"]) {
      expect(workflow, language).toMatch(
        new RegExp(
          `^ {6}mobile_changelog_${language}:\\n(?: {8}.+\\n)*? {8}required: false\\n {8}type: string$`,
          "m",
        ),
      );
    }
  });

  it("refuses a real release started outside main, and works out the versions on main", () => {
    const versions = job("versions");
    const refuse = versions.indexOf(
      "if: ${{ !inputs.dry_run && github.ref != 'refs/heads/main' }}",
    );

    expect(refuse).toBeGreaterThan(-1);
    expect(versions.indexOf("exit 1")).toBeGreaterThan(refuse);
    expect(versions.indexOf("actions/checkout@")).toBeGreaterThan(refuse);
    expect(versions).toMatch(/^ {10}ref: main$/m);
    expect(versions).toContain("fetch-depth: 0");
    expect(versions).toContain(
      "run: node --conditions=@nothomealone/source scripts/release/app-versions.ts ${BETA:+--beta}\n",
    );
  });

  it("checks the released migrations before working out the versions, unconditionally", () => {
    const versions = job("versions");
    const check = versions.indexOf(
      "- name: Check the released migrations\n        run: node scripts/check-released-migrations.ts\n",
    );

    expect(check).toBeGreaterThan(versions.indexOf("fetch-depth: 0"));
    expect(versions.indexOf("scripts/release/app-versions.ts")).toBeGreaterThan(check);
  });

  it("builds each app only when it is bumped, and carries the other one over", () => {
    expect(conditionOf("web-build")).toBe("needs.versions.outputs.web_bumped == 'true'");
    for (const name of ["mobile-check", "mobile-build", "mobile-rebuild", "mobile-compare"]) {
      expect(conditionOf(name), name).toBe("needs.versions.outputs.mobile_bumped == 'true'");
    }
    expect(conditionOf("carry-over")).toBe(
      "needs.versions.outputs.release == 'true' && (needs.versions.outputs.web_bumped != 'true' || needs.versions.outputs.mobile_bumped != 'true')",
    );
    expect(job("carry-over")).toContain("node scripts/release/release-files.ts --app web");
    expect(job("carry-over")).toContain("node scripts/release/release-files.ts --app mobile");
  });

  it("pushes the image and signs only on a real release", () => {
    expect(conditionOf("web-image")).toBe(
      "${{ !inputs.dry_run && needs.versions.outputs.web_bumped == 'true' }}",
    );
    expect(conditionOf("sign")).toContain("&& !inputs.dry_run");
  });

  it("signs once every job before it passed or was skipped, then publishes", () => {
    expect(needsOf("web-image")).toEqual(["versions", "web-build"]);
    expect(needsOf("mobile-compare")).toEqual(["versions", "mobile-build", "mobile-rebuild"]);
    expect(needsOf("sign")).toEqual([
      "versions",
      "approve",
      "web-build",
      "web-image",
      "mobile-check",
      "mobile-build",
      "mobile-rebuild",
      "mobile-compare",
      "carry-over",
    ]);
    expect(conditionOf("sign")).toBe(
      "!cancelled() && !contains(needs.*.result, 'failure') && needs.versions.outputs.release == 'true' && !inputs.dry_run",
    );
    expect(needsOf("publish")).toEqual(["versions", "sign"]);
    expect(conditionOf("publish")).toBe("${{ !cancelled() && needs.sign.result == 'success' }}");
  });

  it("signs in the release-signing environment, the one job with the signing secrets", () => {
    const sign = job("sign");
    const rest = workflow.replace(sign, "");

    expect(workflow.match(/environment: /g)).toHaveLength(2);
    expect(sign).toMatch(/^ {4}environment: release-signing$/m);
    expect(rest).not.toContain("release-signing\n");
    expect(secretNames(workflow)).toEqual(
      [...SIGNING_SECRETS, "PLAY_SERVICE_ACCOUNT_JSON"].toSorted(),
    );
    expect(secretNames(sign)).toEqual(SIGNING_SECRETS);
    for (const secret of SIGNING_SECRETS) {
      expect(rest, secret).not.toContain(`secrets.${secret}`);
      expect(sign.match(new RegExp(`secrets\\.${secret}\\b`, "g")), secret).toHaveLength(1);
      expect(sign, secret).toContain(`${secret}: \${{ secrets.${secret} }}`);
    }
  });

  it("refuses to sign without all four keystore secrets, and checks the pinned certificate", () => {
    const sign = job("sign");

    expect(sign).toContain(
      "for name in MOBILE_KEYSTORE_BASE64 MOBILE_STORE_PASSWORD MOBILE_KEY_ALIAS MOBILE_KEY_PASSWORD; do",
    );
    expect(sign).toContain("trap 'rm -f \"$keystore\"' EXIT");
    expect(sign).toContain('keystore="$RUNNER_TEMP/');
    expect(sign).toContain("node tools/mobile-release/src/check-certificate.ts");
    expect(sign).toContain("--alignment-preserved true");
    expect(sign).toContain('-mapping.txt" dist/release/');
    expect(sign).toContain("apksigcopier compare");
  });

  it("writes and signs one SHA256SUMS after the app is signed, and verifies it", () => {
    const sign = job("sign");
    const sums = sign.indexOf("node scripts/release/write-sums.ts --folder dist/release");
    const signed = sign.indexOf("node scripts/release/sign.ts --folder dist/release");
    const verified = sign.indexOf("node scripts/release/verify.ts dist/release");

    expect(sums).toBeGreaterThan(sign.indexOf("apksigner sign"));
    expect(signed).toBeGreaterThan(sums);
    expect(verified).toBeGreaterThan(signed);
  });

  it("builds the F-Droid APK twice and stops unless both are identical", () => {
    const compare = job("mobile-compare");

    expect(job("mobile-build")).toContain(
      ":androidApp:bundlePlayRelease :androidApp:assembleFdroidRelease",
    );
    expect(job("mobile-build")).toContain(
      'fdroid scanner "dist/mobile/unsigned/nothomealone-$VERSION.apk" 2>&1 | tee scanner.log',
    );
    expect(job("mobile-build")).toContain('! grep --quiet "Scanner found" scanner.log');
    expect(job("mobile-rebuild")).toContain("cache-disabled: true");
    expect(compare).toMatch(
      /if cmp "dist\/mobile\/unsigned\/\$apk" "dist\/mobile\/rebuilt\/\$apk"/,
    );
    expect(compare).toContain("exit 1");
  });

  it("builds ffmpeg through the cache keyed as build.ts keys it, before the tests and the tarballs", () => {
    const build = job("web-build");
    const key = build.indexOf("node scripts/release/ffmpeg/build.ts --cache-key");
    const restore = build.indexOf("uses: actions/cache/restore@");
    const ffmpeg = build.indexOf(
      "run: node scripts/release/ffmpeg/build.ts --arch x64 --arch arm64",
    );
    const save = build.indexOf("uses: actions/cache/save@");
    const tests = build.indexOf("run: pnpm test\n");
    const tarballs = build.indexOf(
      'run: pnpm release:build --version "$VERSION" --repository "$GITHUB_REPOSITORY"\n',
    );

    expect(key).toBeGreaterThan(-1);
    expect(restore).toBeGreaterThan(key);
    expect(ffmpeg).toBeGreaterThan(restore);
    expect(save).toBeGreaterThan(ffmpeg);
    expect(tests).toBeGreaterThan(save);
    expect(tarballs).toBeGreaterThan(tests);
    expect(build).toMatch(/^ {8}if: steps\.ffmpeg-restore\.outputs\.cache-hit != 'true'$/m);
  });

  it("smoke-tests the image before pushing it by digest, and tags it only once the release is filled", () => {
    const image = job("web-image");
    const publish = job("publish");
    const smoke = image.indexOf("scripts/release/container-smoke.ts");
    const push = image.indexOf("--push");
    const upload = publish.indexOf('gh release upload "$TAG"');
    const tag = publish.indexOf("node scripts/release/container.ts tag");
    const isPublic = publish.indexOf("--draft=false --latest");

    expect(smoke).toBeGreaterThan(-1);
    expect(push).toBeGreaterThan(smoke);
    expect(image).toContain("push-to-registry: true");
    expect(upload).toBeGreaterThan(publish.indexOf("Push the tags"));
    expect(tag).toBeGreaterThan(upload);
    expect(isPublic).toBeGreaterThan(tag);
  });

  it("tags each bumped app and the release, never pushing a branch", () => {
    const publish = job("publish");

    expect(publish.indexOf("git fetch --no-tags origin main")).toBeLessThan(
      publish.indexOf("push_tag()"),
    );
    expect(publish).toContain('push_tag "v$WEB_VERSION" "$SOURCE_COMMIT"');
    expect(publish).toContain('push_tag "mobile-v$MOBILE_VERSION" "$COMMIT"');
    expect(publish).toContain('push_tag "$TAG" "$COMMIT"');
    expect(workflow.match(/git push/g)).toEqual(["git push"]);
    expect(publish).toContain('git push origin "$commit:refs/tags/$tag"');
  });

  it("reads contents only, but where it tags and fills the release", () => {
    expect(workflow).toMatch(/^permissions:\n {2}contents: read\n/m);
    expect(workflow.match(/contents: write/g)).toHaveLength(1);
    expect(job("publish")).toMatch(/^ {4}permissions:\n {6}contents: write\n/m);
  });

  it("builds a beta of main behind a toggle, with the beta notice in its notes", () => {
    const versions = job("versions");

    expect(workflow).toMatch(/^ {6}beta:\n(?: {8}.+\n)*? {8}type: boolean\n {8}default: false$/m);
    expect(versions).toContain("BETA: ${{ inputs.beta && 'true' || '' }}");
    expect(versions).toContain("${BETA:+--beta} --repository");
    expect(versions).not.toContain("Refuse a beta");
  });

  it("says what is released in every run's summary, and whether it needs approval", () => {
    const versions = job("versions");
    const gate = versions.indexOf("- name: Say what is released");

    expect(gate).toBeGreaterThan(versions.indexOf("id: plan"));
    expect(versions.slice(gate)).toMatch(
      /^ {8}id: gate\n {8}env:\n {10}GH_TOKEN: \$\{\{ github\.token \}\}$/m,
    );
    expect(versions.slice(gate, versions.indexOf("- name:", gate + 1))).not.toMatch(/^ {8}if:/m);
    expect(versions).toContain(
      '| node scripts/release/release-gate.ts --tag "$TAG" --beta "$BETA"',
    );
    expect(versions).toContain("gate: ${{ steps.gate.outputs.gate }}");
  });

  it("waits for approval in release-approval before signing a beta, or the release after one", () => {
    const approve = job("approve");

    expect(needsOf("approve")).toEqual(["versions"]);
    expect(conditionOf("approve")).toBe(
      "${{ !inputs.dry_run && needs.versions.outputs.release == 'true' && needs.versions.outputs.gate == 'true' }}",
    );
    expect(approve).toMatch(/^ {4}environment: release-approval$/m);
    expect(workflow.replace(approve, "")).not.toContain("release-approval\n");
    expect(secretNames(approve)).toEqual([]);
    expect(approve).not.toContain("actions/checkout@");
  });

  it("signs and publishes the commit the versions job planned, a beta's too", () => {
    const planned = "ref: ${{ needs.versions.outputs.source_commit }}";
    expect(job("sign")).toContain(planned);
    expect(job("publish")).toContain(planned);
    expect(workflow).not.toContain("github.sha");
  });

  it("publishes a beta as a pre-release that never becomes the latest, under its own tag alone", () => {
    const publish = job("publish");

    expect(publish).toContain(
      'if [ "$MOBILE_BUMPED" = true ]; then push_tag "mobile-beta-v$MOBILE_VERSION" "$COMMIT"; fi\n' +
        '            push_tag "$TAG" "$SOURCE_COMMIT"\n          else\n',
    );
    expect(publish).toContain('if [ "$BETA" = true ]; then kind=(--prerelease); fi');
    expect(publish).toContain('--verify-tag --draft "${kind[@]}"');
    expect(publish).toContain("--draft=false --prerelease --latest=false");
    expect(publish.match(/--latest\b(?!=false)/g)).toHaveLength(1);
  });

  it("sends only an app's beta to Play, to the internal track, once its tag and release are out", () => {
    const play = job("play-beta");

    expect(needsOf("play-beta")).toEqual(["versions", "publish"]);
    expect(conditionOf("play-beta")).toBe(
      "!cancelled() && needs.publish.result == 'success' && needs.versions.outputs.beta == 'true' && needs.versions.outputs.mobile_bumped == 'true'",
    );
    expect(play).toContain("uses: ./.github/workflows/publish-to-play.yml\n");
    expect(play).toMatch(/^ {6}track: internal\n {6}mode: live\n {6}listing: false$/m);
    expect(secretNames(play)).toEqual(["PLAY_SERVICE_ACCOUNT_JSON"]);
    expect(workflow.match(/publish-to-play\.yml/g)).toHaveLength(1);
  });

  it("pins every action to a commit", () => {
    // This repository's own workflow runs at the commit Release itself runs at.
    const uses = actionLines(workflow).filter((line) => !line.includes("uses: ./"));

    expect(uses.length).toBeGreaterThan(0);
    for (const line of uses) expect(line).toMatch(PINNED_ACTION);
  });

  it("runs, where it installs nothing, only scripts that import Node's modules", async () => {
    for (const name of [
      "web-image",
      "mobile-build",
      "mobile-rebuild",
      "carry-over",
      "sign",
      "publish",
    ]) {
      const text = job(name);
      expect(text, name).not.toContain("pnpm");
      const scripts = nodeScripts(text);
      expect(scripts.length, name).toBeGreaterThan(0);
      for (const script of scripts) expect(await packageImports(script), script).toEqual([]);
    }
    expect(job("approve")).not.toContain("pnpm");
    expect(nodeScripts(job("approve"))).toEqual([]);
  });
});
