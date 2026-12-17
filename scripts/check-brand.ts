/**
 * Fails when a brand the design system was copied from is left anywhere in apps/, packages/ or
 * deploy/: in a file's contents or in its path (docs/design-system/spec.md#package). The design
 * system is a one-time copy of not-unreachable's, itself a copy of NotNullSoft Admin's, so both
 * brands are looked for. docs/ is not checked, as it has to name the sources.
 *
 * The patterns are deliberately not just "notnull", which would hit Drizzle's `.notNull()`, and the
 * prefixes need a word boundary, so `menu-` is not `nu-`.
 *
 * Usage: node scripts/check-brand.ts [repository root]
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

/** Each source brand, with the pattern that finds its names. */
export const SOURCE_BRANDS = [
  { name: "NotNullSoft", pattern: /notnullsoft|not[-_ ]null[-_ ]soft|\bnns[-_]|nnsoft/i },
  { name: "not-unreachable", pattern: /not[-_ ]?unreachable|\bnu[-_]/i },
] as const;

export const CHECKED_DIRECTORIES = ["apps", "packages", "deploy"] as const;

export interface BrandMatch {
  /** The file's path from the repository's root. */
  readonly path: string;
  /** The 1-based line of the match in the file's contents; null when the match is in the path. */
  readonly line: number | null;
  readonly match: string;
}

/**
 * The publisher's own names, which are no copied brand: the Android application ID
 * (docs/mobile-app/decisions/0021-application-id-and-package.md), also the scheme of the sign-in
 * app link (docs/mobile-app/decisions/0023-sign-in-link-on-the-apps-own-scheme.md), and the
 * publisher's domain, which hosts the app's download page (docs/mobile-app/decisions/0018), and
 * the publisher's legal name, which the store listings name as the app's author
 * (docs/mobile-app/decisions/0021-application-id-and-package.md).
 */
export const PUBLISHER_NAMES =
  /com\.notnullsoft\.nothomealone|\bnotnullsoft\.pl\b|\bNotNullSoft sp\. z o\.o\./gi;

function brandMatchesIn(text: string): string[] {
  const withoutPublisher = text.replaceAll(PUBLISHER_NAMES, "");
  return SOURCE_BRANDS.flatMap(({ pattern }) => pattern.exec(withoutPublisher)?.[0] ?? []);
}

/** The matches in a file's path and, unless it is binary (holds a NUL byte), in its contents. */
export function findBrandMatches(filePath: string, contents: Buffer | null): BrandMatch[] {
  const inPath = brandMatchesIn(filePath).map((match) => ({ path: filePath, line: null, match }));
  if (contents === null || contents.includes(0)) return inPath;
  const inContents = contents
    .toString("utf8")
    .split(/\r?\n/)
    .flatMap((text, index) =>
      brandMatchesIn(text).map((match) => ({ path: filePath, line: index + 1, match })),
    );
  return [...inPath, ...inContents];
}

/** The files git knows under the checked directories: tracked ones, and new ones it doesn't ignore. */
export function listFiles(root: string): string[] {
  const output = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", ...CHECKED_DIRECTORIES],
    { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  return [...new Set(output.split("\0").filter((file) => file !== ""))];
}

function readIfPresent(file: string): Buffer | null {
  try {
    return readFileSync(file);
  } catch (error) {
    // A tracked file deleted in the working tree has nothing left to check but its name.
    if (
      error instanceof Error &&
      "code" in error &&
      (error.code === "ENOENT" || error.code === "EISDIR")
    ) {
      return null;
    }
    throw error;
  }
}

export function checkBrand(root: string): BrandMatch[] {
  return listFiles(root).flatMap((file) =>
    findBrandMatches(file, readIfPresent(path.join(root, file))),
  );
}

export function formatMatch(match: BrandMatch): string {
  return match.line === null
    ? `${match.path}: file name matches "${match.match}"`
    : `${match.path}:${match.line}: ${match.match}`;
}

function main(): void {
  const root = path.resolve(process.argv[2] ?? ".");
  const matches = checkBrand(root);
  if (matches.length > 0) {
    console.error(matches.map(formatMatch).join("\n"));
    console.error(
      `\nA source brand (${SOURCE_BRANDS.map(({ name }) => name).join(", ")}) is left in ${CHECKED_DIRECTORIES.join("/, ")}/ (docs/design-system/spec.md#package).`,
    );
    process.exitCode = 1;
  }
}

if (import.meta.main) {
  main();
}
