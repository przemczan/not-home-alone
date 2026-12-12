// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { brandIcons, brandSvgs, logoCopies, logoFiles, renderIcon } from "./render-brand-icons.ts";

const brand = new URL("../src/brand/", import.meta.url);

function committed(file: string): Buffer {
  return readFileSync(new URL(file, brand));
}

describe("render-brand-icons", () => {
  it.each(logoFiles)("%s in src/brand is the copy of docs/design-system/logo/", (file) => {
    const copy = logoCopies().find((entry) => entry.file === file);

    expect(copy).toBeDefined();
    expect(committed(file).equals(copy?.contents ?? Buffer.alloc(0))).toBe(true);
  });

  it.each(brandSvgs().map(({ file, contents }) => [file, contents]))(
    "the committed %s is what the script draws",
    (file, contents) => {
      expect(committed(file).toString("utf8")).toBe(contents);
    },
  );

  it.each(brandIcons.map((icon) => [icon.output, icon] as const))(
    "the committed %s is what the script renders",
    (_, icon) => {
      expect(committed(icon.output).equals(renderIcon(icon))).toBe(true);
    },
  );
});
