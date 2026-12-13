import { describe, expect, it } from "vitest";
import { parseSums, SumsError } from "./sums.ts";

const TARBALL = "nothomealone-1.2.3-linux-x64.tar.gz";
const HASH = "a".repeat(64);

describe("parseSums", () => {
  it("reads one file's sum per line", () => {
    expect(parseSums(`${HASH}  ${TARBALL}\n${"b".repeat(64)}  install.sh\n`)).toEqual([
      { sha256: HASH, name: TARBALL },
      { sha256: "b".repeat(64), name: "install.sh" },
    ]);
  });

  it.each([
    ["an empty file", ""],
    ["no final newline", `${HASH}  ${TARBALL}`],
    ["a blank line", `${HASH}  ${TARBALL}\n\n`],
    ["one space", `${HASH} ${TARBALL}\n`],
    ["the binary marker", `${HASH} *${TARBALL}\n`],
    ["an upper-case hash", `${HASH.toUpperCase()}  ${TARBALL}\n`],
    ["a short hash", `${HASH.slice(1)}  ${TARBALL}\n`],
    ["a carriage return", `${HASH}  ${TARBALL}\r\n`],
    ["a path", `${HASH}  dist/${TARBALL}\n`],
    ["a . name", `${HASH}  .\n`],
    ["a .. name", `${HASH}  ..\n`],
    ["a good line beside a bad one", `${HASH}  ${TARBALL}\nnot a sum\n`],
  ])("refuses %s", (_case, text) => {
    expect(() => parseSums(text)).toThrow(SumsError);
  });

  it("refuses a file listed twice", () => {
    expect(() => parseSums(`${HASH}  ${TARBALL}\n${"b".repeat(64)}  ${TARBALL}\n`)).toThrow(
      `lists ${TARBALL} twice`,
    );
  });
});
