// The verify side of SHA256SUMS, a copy of scripts/release/checksums.ts's parser: the helper may
// import nothing outside its package. The signed fixture keeps the two copies agreeing.

export const SUMS_FILE = "SHA256SUMS";

export interface FileSum {
  readonly name: string;
  readonly sha256: string;
}

export class SumsError extends Error {
  override readonly name = "SumsError";
}

const SUM_LINE = /^([0-9a-f]{64}) {2}([^/\n\r]+)$/;

/** Reads SHA256SUMS strictly: any line that isn't exactly one file's sum refuses the whole file. */
export function parseSums(text: string): FileSum[] {
  if (text === "" || !text.endsWith("\n")) {
    throw new SumsError(`${SUMS_FILE} must hold at least one line, each ending in a newline`);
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
        throw new SumsError(`${SUMS_FILE} line ${index + 1} is not "<sha256>  <file name>"`);
      }
      return { sha256: match[1], name: match[2] };
    });
  const names = sums.map((sum) => sum.name);
  const repeated = names.filter((name, index) => names.indexOf(name) !== index);
  if (repeated.length > 0) throw new SumsError(`${SUMS_FILE} lists ${repeated.join(", ")} twice`);
  return sums;
}
