// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { basename } from "node:path";
import { describe, expect, it } from "vitest";
import {
  designIcons,
  newDesignIcons,
  formatNumber,
  iconResource,
  logoVector,
  lucideIcon,
  outputs,
  pathData,
  renderVector,
  spacedArcFlags,
  staleOutputs,
} from "./build-mobile-icons.ts";

function readOrEmpty(path: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return "";
  }
}

/** Reads the repository's files, with ic_check.xml drawn with another stroke. */
function drifted(path: string): string {
  const text = readOrEmpty(path);
  return basename(path) === "ic_check.xml"
    ? text.replace('android:strokeWidth="1.75"', 'android:strokeWidth="2"')
    : text;
}

/** Reads the repository's files, as if logo_mark_dark.xml were missing. */
function withoutDarkMark(path: string): string {
  return basename(path) === "logo_mark_dark.xml" ? "" : readOrEmpty(path);
}

const html = (table: string, body = "") =>
  `<body>${body}</body>\n<script>\nconst ICONS = {\n${table}\n};\n</script>`;

/** The drawable folder as it is, with two stale drawables of the script's and two files it doesn't own. */
function withExtraFiles(folder: string): string[] {
  return [
    ...readdirSync(folder),
    "ic_removed_icon.xml",
    "logo_old.xml",
    "background.xml",
    "ic_photo.png",
  ];
}

describe("build-mobile-icons", () => {
  it("the committed drawables and NOTICE.md are what the script writes", async () => {
    expect(await staleOutputs()).toEqual([]);
  });

  it("writes an ic_ drawable for every icon the mobile design draws, and the four logos", async () => {
    const design = readFileSync(
      new URL("../../../docs/mobile-app/design/mobile-app.html", import.meta.url),
      "utf8",
    );
    const files = (await outputs()).map(({ path }) => basename(path));
    for (const name of designIcons(design)) expect(files).toContain(`${iconResource(name)}.xml`);
    for (const logo of ["logo_mark_light", "logo_mark_dark", "logo_full_light", "logo_full_dark"])
      expect(files).toContain(`${logo}.xml`);
    expect(files).toContain("NOTICE.md");
  });

  it("--check fails when a drawable drifts", async () => {
    const stale = await staleOutputs(drifted);
    expect(stale).toHaveLength(1);
    expect(stale[0]).toMatch(/drawable[\\/]ic_check\.xml$/);
  });

  it("--check fails when a drawable is missing", async () => {
    const stale = await staleOutputs(withoutDarkMark);
    expect(stale).toHaveLength(1);
    expect(stale[0]).toMatch(/drawable[\\/]logo_mark_dark\.xml$/);
  });

  it("--check fails on an ic_ or logo_ drawable it doesn't write, and leaves other files alone", async () => {
    const stale = await staleOutputs(readOrEmpty, withExtraFiles);
    expect(stale.map((path) => basename(path))).toEqual(["ic_removed_icon.xml", "logo_old.xml"]);
  });

  it("reads the design's icons from its ICONS table, sorted", () => {
    const table = ['  "x": \'<path d="M18 6 6 18"/>\',', "  \"bell\": '<path/>',"].join("\n");
    expect(designIcons(html(table, '<i data-i="bell"></i>'))).toEqual(["bell", "x"]);
  });

  it("reads the new design's icons from its symbols, sorted", () => {
    const symbols = '<symbol id="i-x" viewBox="0 0 24 24"/><symbol id="i-layout-grid"/>';
    expect(newDesignIcons(symbols)).toEqual(["layout-grid", "x"]);
  });

  it("fails loudly when the design uses an icon its ICONS table lacks", () => {
    expect(() => designIcons(html("  \"x\": '',", '<i data-i="pizza"></i>'))).toThrow(/pizza/);
  });

  it("fails loudly on a name that isn't a Lucide icon", async () => {
    await expect(lucideIcon("not-a-lucide-icon")).rejects.toThrow(/isn't an icon of lucide-react/);
  });

  it("follows a renamed Lucide icon to its new name", async () => {
    const icon = await lucideIcon("circle-alert");
    expect(icon.name).toBe("circle-exclamation-point");
    expect(icon.node.map(([tag]) => tag)).toEqual(["circle", "line", "line"]);
  });

  it("converts each shape to the same outline as path data", () => {
    expect(pathData("circle", { cx: "12", cy: "12", r: "10" })).toBe(
      "M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12Z",
    );
    expect(pathData("ellipse", { cx: "12", cy: "5", rx: "9", ry: "3" })).toBe(
      "M21 5A9 3 0 1 1 3 5A9 3 0 1 1 21 5Z",
    );
    expect(pathData("rect", { width: "20", height: "5", x: "2", y: "3", rx: "1" })).toBe(
      "M3 3H21A1 1 0 0 1 22 4V7A1 1 0 0 1 21 8H3A1 1 0 0 1 2 7V4A1 1 0 0 1 3 3Z",
    );
    expect(pathData("rect", { width: "8", height: "4", x: "8", y: "2", rx: "1", ry: "3" })).toBe(
      "M9 2H15A1 2 0 0 1 16 4V4A1 2 0 0 1 15 6H9A1 2 0 0 1 8 4V4A1 2 0 0 1 9 2Z",
    );
    expect(pathData("rect", { width: "4", height: "2" })).toBe("M0 0H4V2H0Z");
    expect(pathData("line", { x1: "12", x2: "12.01", y1: "16", y2: "16" })).toBe("M12 16L12.01 16");
    expect(pathData("polyline", { points: "22 12 16 12 14 15 10 15 8 12 2 12" })).toBe(
      "M22 12L16 12L14 15L10 15L8 12L2 12",
    );
    expect(pathData("polygon", { points: "1,2 3,4 5,6" })).toBe("M1 2L3 4L5 6Z");
    expect(pathData("path", { d: "M20 6 9 17l-5-5" })).toBe("M20 6 9 17l-5-5");
  });

  it("spaces arc flags that run into the next number, and changes nothing else", () => {
    expect(spacedArcFlags("M6 12h9a4 4 0 010 8H7a1 1 0 01-1-1")).toBe(
      "M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1",
    );
    expect(spacedArcFlags("M2 2l.5.5a1.5 1.5 0 0 0-1.5 1.5z")).toBe(
      "M2 2l.5.5a1.5 1.5 0 0 0-1.5 1.5z",
    );
    expect(() => spacedArcFlags("M2 2 % 3")).toThrow(/M2 2 % 3/);
  });

  it("formats numbers to at most 3 decimals, trailing zeros trimmed", () => {
    expect([1.75, 209.72, 2 / 3, -0.0001, 3.1].map(formatNumber)).toEqual([
      "1.75",
      "209.72",
      "0.667",
      "0",
      "3.1",
    ]);
  });

  it("keeps a logo's colours and stroke", () => {
    const svg = [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">',
      '  <path d="M5 15l11-9 11 9" fill="none" stroke="#f23d0f" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>',
      '  <circle cx="12" cy="21.5" r="4.25" fill="#abc"/>',
      "</svg>",
    ].join("\n");
    const xml = renderVector(logoVector("logo.svg", svg));
    expect(xml).toContain('android:width="32dp"');
    expect(xml).toContain('android:strokeColor="#FFF23D0F"');
    expect(xml).toContain('android:strokeWidth="3.5"');
    expect(xml).toContain('android:fillColor="#FFAABBCC"');
  });

  it.each([
    ["a group", '<g fill="#000"><path d="M0 0h1" fill="#000"/></g>'],
    ["an attribute it can't draw", '<rect width="1" height="1" fill="#000" opacity=".5"/>'],
    ["a shape it can't draw", '<line x1="0" y1="0" x2="1" y2="1" fill="#000"/>'],
    ["a colour it can't read", '<rect width="1" height="1" fill="red"/>'],
    ["a shape with no fill", '<rect width="1" height="1"/>'],
  ])("fails loudly on a logo with %s", (_, body) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${body}</svg>`;
    expect(() => logoVector("logo.svg", svg)).toThrow(/logo\.svg/);
  });
});
