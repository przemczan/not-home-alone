import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";

/**
 * A release folder's checksums, in `sha256sum`'s own format so `sha256sum -c SHA256SUMS` checks
 * them: `<64 lower-case hex>  <file name>`, one line per file, sorted by name, each ending in LF.
 */
export const SUMS_FILE = "SHA256SUMS";

export interface FileSum {
  readonly name: string;
  readonly sha256: string;
}

export class ChecksumsError extends Error {
  override readonly name = "ChecksumsError";
}

const SUM_LINE = /^([0-9a-f]{64}) {2}([^/\n\r]+)$/;

/**
 * SHA256SUMS and the signature beside it, which SHA256SUMS never lists. Any other name, however
 * alike, is a release file that must be listed.
 */
function isSumsFile(name: string): boolean {
  return name === SUMS_FILE || name === `${SUMS_FILE}.sig`;
}

function byName(left: FileSum, right: FileSum): number {
  if (left.name === right.name) return 0;
  return left.name < right.name ? -1 : 1;
}

export function formatSums(sums: readonly FileSum[]): string {
  return sums
    .toSorted(byName)
    .map(({ sha256, name }) => `${sha256}  ${name}\n`)
    .join("");
}

/** Reads SHA256SUMS strictly: any line that isn't exactly one file's sum refuses the whole file. */
export function parseSums(text: string): FileSum[] {
  if (text === "" || !text.endsWith("\n")) {
    throw new ChecksumsError(`${SUMS_FILE} must hold at least one line, each ending in a newline`);
  }
  const sums = text
    .slice(0, -1)
    .split("\n")
    .map((line, index) => {
      const match = SUM_LINE.exec(line);
      if (
        match?.[1] === undefined ||
        match[2] === undefined ||
        match[2] === "." ||
        match[2] === ".."
      ) {
        throw new ChecksumsError(`${SUMS_FILE} line ${index + 1} is not "<sha256>  <file name>"`);
      }
      return { sha256: match[1], name: match[2] };
    });
  const names = sums.map((sum) => sum.name);
  const repeated = names.filter((name, index) => names.indexOf(name) !== index);
  if (repeated.length > 0)
    throw new ChecksumsError(`${SUMS_FILE} lists ${repeated.join(", ")} twice`);
  return sums;
}

/** The file's SHA-256, read as a stream, as a tarball is too big to read whole. */
export async function sha256OfFile(file: string): Promise<string> {
  const hash = createHash("sha256");
  await pipeline(createReadStream(file), async (chunks: AsyncIterable<Buffer>) => {
    for await (const chunk of chunks) hash.update(chunk);
  });
  return hash.digest("hex");
}

/** The files SHA256SUMS covers: every file in the folder but SHA256SUMS(.sig); anything else fails. */
export async function releaseFiles(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true });
  const others = entries.filter((entry) => !entry.isFile()).map((entry) => entry.name);
  if (others.length > 0) {
    throw new ChecksumsError(
      `The release folder ${folder} may hold files only, not ${others.toSorted().join(", ")}`,
    );
  }
  return entries
    .map((entry) => entry.name)
    .filter((name) => !isSumsFile(name))
    .toSorted();
}

async function sumsOf(folder: string, names: readonly string[]): Promise<FileSum[]> {
  return Promise.all(
    names.map(async (name) => ({ name, sha256: await sha256OfFile(join(folder, name)) })),
  );
}

/** Writes the folder's SHA256SUMS, listing every file in it, and returns its text. */
export async function writeSums(folder: string): Promise<string> {
  const text = formatSums(await sumsOf(folder, await releaseFiles(folder)));
  if (text === "") throw new ChecksumsError(`The release folder ${folder} holds no files`);
  await writeFile(join(folder, SUMS_FILE), text, { mode: 0o644 });
  return text;
}

/** Fails, naming every missing, changed or unlisted file, unless `text` matches the folder exactly. */
export async function checkSums(folder: string, text: string): Promise<void> {
  const listed = parseSums(text);
  const present = await releaseFiles(folder);
  const listedNames = new Set(listed.map((sum) => sum.name));
  const missing = listed.filter((sum) => !present.includes(sum.name)).map((sum) => sum.name);
  const unlisted = present.filter((name) => !listedNames.has(name));
  const found = await sumsOf(
    folder,
    listed.filter((sum) => present.includes(sum.name)).map((sum) => sum.name),
  );
  const changed = found
    .filter((sum) => listed.find((entry) => entry.name === sum.name)?.sha256 !== sum.sha256)
    .map((sum) => sum.name);
  const problems = [
    ...missing.map((name) => `  missing: ${name}`),
    ...changed.map((name) => `  changed: ${name}`),
    ...unlisted.map((name) => `  not listed: ${name}`),
  ];
  if (problems.length > 0) {
    throw new ChecksumsError(`${SUMS_FILE} doesn't match ${folder}:\n${problems.join("\n")}`);
  }
}
