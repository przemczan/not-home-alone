import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The helper runs as root from /usr/lib/nothomealone/helper/ with no node_modules: it may import
// Node's own modules and its own files, nothing else.
const source = fileURLToPath(new URL(".", import.meta.url));

/** The specifiers of every static import, `export … from` and dynamic import in the text. */
function importSpecifiers(text: string): string[] {
  const patterns = [
    /^\s*(?:import|export)\s[^;]*?\sfrom\s*["']([^"']+)["']/gm,
    /^\s*import\s*["']([^"']+)["']/gm,
    /\bimport\s*\(\s*["'`]([^"'`]+)["'`]\s*\)/g,
    /\bimport\s*\(\s*([^"'`\s)][^)]*)\)/g,
  ];
  return patterns.flatMap((pattern) => [...text.matchAll(pattern)].map((match) => match[1] ?? ""));
}

async function sourceFiles(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true, recursive: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".ts"))
    .filter((entry) => !entry.name.endsWith(".test.ts"))
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((file) => !relative(folder, file).split("/").includes("test-support"));
}

function allowed(specifier: string): boolean {
  return specifier.startsWith("node:") || specifier.startsWith("./") || specifier.startsWith("../");
}

describe("the helper's imports", () => {
  it("finds every kind of import", () => {
    const text = [
      'import { a } from "node:fs";',
      'import type { B } from "./b.ts";',
      "import {\n  c,\n  d,\n} from 'vitest';",
      'export * from "../e.ts";',
      'export { f } from "left-pad";',
      'import "side-effect";',
      'const g = await import("node:os");',
      "const h = await import(name);",
    ].join("\n");

    expect(importSpecifiers(text)).toEqual([
      "node:fs",
      "./b.ts",
      "vitest",
      "../e.ts",
      "left-pad",
      "side-effect",
      "node:os",
      "name",
    ]);
  });

  it("are only node: modules and relative paths", async () => {
    const files = await sourceFiles(source);
    const outside = await Promise.all(
      files.map(async (file) =>
        importSpecifiers(await readFile(file, "utf8"))
          .filter((specifier) => !allowed(specifier))
          .map((specifier) => `${relative(source, file)}: ${specifier}`),
      ),
    );

    expect(files.length).toBeGreaterThan(5);
    expect(outside.flat()).toEqual([]);
  });
});
