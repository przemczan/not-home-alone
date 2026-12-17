import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkBrand, formatMatch } from "./check-brand.ts";

// Built at run time, so this file never holds the strings it looks for.
const word = (...parts: string[]): string => parts.join("");
const COMPANY = word("Not", "Null", "Soft");
const COMPANY_SHORT = word("nn", "soft");
const PRODUCT = word("not", "-", "unreachable");
/** Each name the check must catch: the text written, and what the check reports as the match. */
const NAMES: [string, string, string][] = [
  ["the company name", `${COMPANY}Admin`, COMPANY],
  [
    "the spaced company name",
    word("not", " ", "null", " ", "soft"),
    word("not", " ", "null", " ", "soft"),
  ],
  [
    "the mixed company name",
    word("Not", "-", "Null", "_", "Soft"),
    word("Not", "-", "Null", "_", "Soft"),
  ],
  ["the company prefix", word("n", "ns", "-spin"), word("n", "ns", "-")],
  ["the company snake prefix", word("N", "NS", "_TOKEN"), word("N", "NS", "_")],
  ["the company short name", `${COMPANY_SHORT}.com`, COMPANY_SHORT],
  ["the product name", `${PRODUCT}/design-system`, PRODUCT],
  ["the product name in camel case", word("Not", "Unreachable", "App"), word("Not", "Unreachable")],
  ["the spaced product name", word("Not", " ", "Unreachable"), word("Not", " ", "Unreachable")],
  ["the snake product name", word("NOT", "_", "UNREACHABLE"), word("NOT", "_", "UNREACHABLE")],
  ["the product prefix", word("--", "n", "u-menu-x"), word("n", "u-")],
  ["the product snake prefix", word("N", "U_", "THEME"), word("N", "U_")],
];

const repositories: string[] = [];

/** A throwaway git repository with the given files (path → contents), all added to the index. */
function repository(files: Record<string, string | Buffer>): string {
  const root = mkdtempSync(path.join(tmpdir(), "check-brand-"));
  repositories.push(root);
  execFileSync("git", ["init", "--quiet"], { cwd: root });
  for (const [file, contents] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), contents);
  }
  execFileSync("git", ["add", "--all"], { cwd: root });
  return root;
}

afterEach(() => {
  for (const root of repositories.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("checkBrand", () => {
  it.each(NAMES)("fails on %s in a file's contents", (_name, text, match) => {
    const root = repository({
      "apps/web/src/a.ts": `export const ok = 1;\nconst label = "${text}";\n`,
    });
    expect(checkBrand(root).map(formatMatch)).toEqual([`apps/web/src/a.ts:2: ${match}`]);
  });

  it.each(NAMES)("fails on %s in a file's name", (_name, text, match) => {
    const file = `packages/design-system/src/${text}.svg`;
    const root = repository({ [file]: "<svg />\n" });
    expect(checkBrand(root).map(formatMatch)).toEqual([`${file}: file name matches "${match}"`]);
  });

  it("reports both brands on one line", () => {
    const root = repository({ "apps/server/src/a.ts": `// ${COMPANY} and ${PRODUCT}\n` });
    expect(checkBrand(root).map(formatMatch)).toEqual([
      `apps/server/src/a.ts:1: ${COMPANY}`,
      `apps/server/src/a.ts:1: ${PRODUCT}`,
    ]);
  });

  it("checks deploy/ too, and files git doesn't track yet", () => {
    const root = repository({});
    mkdirSync(path.join(root, "deploy"));
    writeFileSync(path.join(root, "deploy", "compose.yml"), `image: ${PRODUCT}\n`);
    expect(checkBrand(root).map((match) => match.path)).toEqual(["deploy/compose.yml"]);
  });

  it("passes on Drizzle's .notNull(), the nha- prefix and words that end in the prefix", () => {
    const root = repository({
      "apps/server/src/schema.ts": 'export const name = text("name").notNull();\n',
      "packages/design-system/src/Menu.tsx":
        'const width = "--nha-menu-w";\nconst key = "nha-theme";\nconst menu = "menu-item";\nconst dnns_x = 1;\nconst menu_id = 2;\n',
    });
    expect(checkBrand(root)).toEqual([]);
  });

  it("passes on the app's application ID, but not on the brand beside it", () => {
    const root = repository({
      "apps/mobile/build.gradle.kts":
        'applicationId = "com.notnullsoft.nothomealone"\nval nns = "com.notnullsoft.other"\n',
    });
    expect(checkBrand(root)).toEqual([
      { path: "apps/mobile/build.gradle.kts", line: 2, match: "notnullsoft" },
    ]);
  });

  it("passes on the publisher's domain, but not on another domain of the brand", () => {
    const root = repository({
      "apps/mobile/gradle.properties":
        "nha.appDownloadPage=https://notnullsoft.pl/nothomealone/\nnha.other=https://notnullsoft.com/\n",
    });
    expect(checkBrand(root)).toEqual([
      { path: "apps/mobile/gradle.properties", line: 2, match: "notnullsoft" },
    ]);
  });

  it("passes on the publisher's legal name, but not on the bare brand", () => {
    const root = repository({
      "apps/mobile/fdroid/recipe.yml": "AuthorName: NotNullSoft sp. z o.o.\nName: NotNullSoft\n",
    });
    expect(checkBrand(root)).toEqual([
      { path: "apps/mobile/fdroid/recipe.yml", line: 2, match: "NotNullSoft" },
    ]);
  });

  it("passes on docs/ and other folders outside apps/, packages/ and deploy/", () => {
    const root = repository({
      "docs/design-system/spec.md": `A copy of ${PRODUCT}'s, itself ${COMPANY}'s.\n`,
      [`scripts/${PRODUCT}.ts`]: `// ${COMPANY}\n`,
    });
    expect(checkBrand(root)).toEqual([]);
  });

  it("skips a binary file's contents but still checks its name", () => {
    const binary = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00]),
      Buffer.from(`${COMPANY} ${PRODUCT}`),
    ]);
    const root = repository({
      "packages/design-system/src/brand/logo.png": binary,
      [`apps/web/public/${PRODUCT}.png`]: binary,
    });
    expect(checkBrand(root).map(formatMatch)).toEqual([
      `apps/web/public/${PRODUCT}.png: file name matches "${PRODUCT}"`,
    ]);
  });
});
