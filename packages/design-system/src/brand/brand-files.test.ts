// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  APP_ICON_SCALE,
  brandIcons,
  currentLogoFiles,
  logoFiles,
} from "../../scripts/render-brand-icons.ts";
import { loadTokenSource, resolveValue } from "../../scripts/token-source.ts";
import { MARK_CORNER_RADIUS, MARK_SIZE, MARK_VIEW_BOX, mark } from "./mark.ts";
import { LOGO_VIEW_BOX, name } from "./name.ts";

const brand = new URL("./", import.meta.url);
const docsLogo = new URL("../../../../docs/design-system/logo/", import.meta.url);
const source = loadTokenSource();

function token(tokenName: string, theme: "light" | "dark"): string {
  return resolveValue(source, tokenName, theme).toLowerCase();
}

function text(file: string): string {
  return readFileSync(new URL(file, brand), "utf8");
}

/** The value of each `name="…"` attribute on the elements of one tag, in document order. */
function attributes(svg: string, tag: string): Record<string, string>[] {
  return [...svg.matchAll(new RegExp(`<${tag}\\b([^>]*)>`, "g"))].map((match) =>
    Object.fromEntries(
      [...(match[1] ?? "").matchAll(/([\w:-]+)="([^"]*)"/g)].map((pair) => [pair[1], pair[2]]),
    ),
  );
}

type Point = readonly [number, number];

/** The vertices of a path made of M, m, L and l commands only. */
function polyline(data: string): Point[] {
  const points: Point[] = [];
  for (const [, command, args] of data.matchAll(/([MmLl])([^MmLl]*)/g)) {
    const numbers = (args ?? "").match(/-?\d*\.?\d+/g)?.map(Number) ?? [];
    for (let index = 0; index + 1 < numbers.length; index += 2) {
      const x = numbers[index] ?? 0;
      const y = numbers[index + 1] ?? 0;
      const last = points.at(-1) ?? [0, 0];
      const relative = command === "m" || command === "l";
      points.push(relative ? [last[0] + x, last[1] + y] : [x, y]);
    }
  }
  return points;
}

const svgFiles = readdirSync(brand).filter((file) => file.endsWith(".svg"));

describe("the brand files", () => {
  it("are all there", () => {
    expect(svgFiles.toSorted()).toEqual([...logoFiles, "favicon.svg", "app-icon.svg"].toSorted());
  });

  it.each(logoFiles)("%s equals docs/design-system/logo/ byte for byte", (file) => {
    const copy = readFileSync(new URL(file, brand));
    expect(copy.equals(readFileSync(new URL(file, docsLogo)))).toBe(true);
  });

  it.each(svgFiles)("%s is self-contained", (file) => {
    const svg = text(file);

    expect(svg).not.toMatch(/\bhref\s*=/i);
    expect(svg).not.toMatch(/url\(/i);
    expect(svg).not.toMatch(/@import/i);
    expect(svg).not.toMatch(/<(image|script|use|foreignObject|iframe|link)\b/i);
    // The SVG namespace is the only URL: an identifier the browser never fetches.
    expect(svg.replace(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/, "<svg")).not.toMatch(
      /https?:|\/\/|data:/i,
    );
  });

  it("favicon.svg switches its square to the dark one with prefers-color-scheme", () => {
    const svg = text("favicon.svg");

    expect(svg).toMatch(
      new RegExp(
        `@media \\(prefers-color-scheme: dark\\) \\{\\s*\\.square \\{ fill: ${token("nha-muted", "dark")}; \\}`,
      ),
    );
    expect(svg).toContain(`.square { fill: ${token("nha-muted", "light")}; }`);
  });

  it.each(brandIcons.map((icon) => [icon.output, icon.size] as const))(
    "%s is a %ipx square PNG",
    (file, size) => {
      const png = readFileSync(new URL(file, brand));

      expect(png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);
      expect(png.toString("ascii", 12, 16)).toBe("IHDR");
      expect(png.readUInt32BE(16)).toBe(size);
      expect(png.readUInt32BE(20)).toBe(size);
    },
  );
});

describe.each(currentLogoFiles)("%s", (file) => {
  const svg = text(file);
  const theme = file.endsWith("-light.svg") ? "light" : "dark";
  const full = file.startsWith("nothomealone-logo");
  const [square] = attributes(svg, "rect");
  const [roof, ...namePaths] = attributes(svg, "path");
  const circles = attributes(svg, "circle");

  it("draws mark.ts, and the full logo name.ts", () => {
    // The outer <svg> only sizes the export; the drawing has its own inside.
    const [, drawing] = attributes(svg, "svg");
    expect(drawing?.["viewBox"]).toBe(full ? LOGO_VIEW_BOX : MARK_VIEW_BOX);
    expect(square).toMatchObject({
      width: String(MARK_SIZE),
      height: String(MARK_SIZE),
      rx: String(MARK_CORNER_RADIUS),
    });
    expect(roof).toMatchObject({
      d: mark.roof,
      fill: "none",
      "stroke-width": String(mark.roofWidth),
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    });
    expect(
      circles.map(({ cx, cy, r }) => ({ cx: Number(cx), cy: Number(cy), r: Number(r) })),
    ).toEqual(mark.dots);
    expect(namePaths.map((path) => path["d"])).toEqual(full ? [name.not, name.homealone] : []);
    expect(attributes(svg, "g")).toEqual(full ? [{ transform: name.transform }] : []);
  });

  it(`takes its colours from the ${theme} tokens`, () => {
    expect(square?.["fill"]?.toLowerCase()).toBe(token("nha-muted", theme));
    expect(roof?.["stroke"]?.toLowerCase()).toBe(token("nha-indicator", theme));
    for (const circle of circles) {
      expect(circle["fill"]?.toLowerCase()).toBe(token("nha-indicator", theme));
    }
    expect(namePaths.map((path) => path["fill"]?.toLowerCase())).toEqual(
      full ? [token("nha-indicator", theme), token("nha-foreground", theme)] : [],
    );
  });
});

describe("the app icon", () => {
  /** The launcher's safe zone: a circle of 40% of the icon's side around its centre. */
  const safeRadius = MARK_SIZE * 0.4;
  const centre = MARK_SIZE / 2;
  const distance = ([x, y]: Point): number => Math.hypot(x - centre, y - centre);

  it("scales the drawing about the centre by APP_ICON_SCALE", () => {
    expect(text("app-icon.svg")).toContain(
      `transform="translate(${centre} ${centre}) scale(${APP_ICON_SCALE}) translate(-${centre} -${centre})"`,
    );
  });

  it("keeps the roof, with its round caps and joins, and the dots inside the safe circle", () => {
    // A stroke's farthest point from the centre is at a vertex (distance is convex along each
    // segment), pushed out by half the stroke width by the round cap or join.
    const roofReach = Math.max(
      ...polyline(mark.roof).map((point) => distance(point) + mark.roofWidth / 2),
    );
    const dotReach = Math.max(...mark.dots.map(({ cx, cy, r }) => distance([cx, cy]) + r));

    expect(roofReach * APP_ICON_SCALE).toBeLessThanOrEqual(safeRadius);
    expect(dotReach * APP_ICON_SCALE).toBeLessThanOrEqual(safeRadius);
  });
});
