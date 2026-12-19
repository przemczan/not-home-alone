import { zxyToTileId } from "pmtiles";
import type { TileBox } from "../../ports/map-file.ts";

/** Web Mercator's edge: tiles end there. */
const MAX_LATITUDE = 85.0511287798066;

/**
 * The tile ids the boxes cover, as sorted, disjoint, half-open ranges `[start, end)`. Tile ids run
 * along a Hilbert curve within each zoom, which visits every aligned square of 2^k × 2^k tiles in
 * one stretch of 4^k ids, so a box splits into a few such squares along its edges and stays a
 * short list even for a country at zoom 15.
 */
export class TileRanges {
  readonly #starts: Float64Array;
  readonly #ends: Float64Array;

  private constructor(starts: Float64Array, ends: Float64Array) {
    this.#starts = starts;
    this.#ends = ends;
  }

  static ofBoxes(boxes: readonly TileBox[]): TileRanges {
    const ranges: [number, number][] = [];
    for (const box of boxes) {
      for (let z = box.minZoom; z <= box.maxZoom; z++) addBox(ranges, z, tileRect(box, z));
    }
    ranges.sort((a, b) => a[0] - b[0]);
    const starts: number[] = [];
    const ends: number[] = [];
    for (const [start, end] of ranges) {
      const last = ends.length - 1;
      if (last >= 0 && start <= (ends[last] ?? 0)) {
        ends[last] = Math.max(ends[last] ?? 0, end);
      } else {
        starts.push(start);
        ends.push(end);
      }
    }
    return new TileRanges(Float64Array.from(starts), Float64Array.from(ends));
  }

  get count(): number {
    return this.#starts.length;
  }

  /** Whether any tile id in `[start, end)` is covered. */
  intersects(start: number, end: number): boolean {
    const index = this.#firstEndingAfter(start);
    return index < this.count && (this.#starts[index] ?? Infinity) < end;
  }

  /** Calls back with each covered stretch of `[start, end)`, in order. */
  forEachWithin(start: number, end: number, each: (from: number, to: number) => void): void {
    for (let i = this.#firstEndingAfter(start); i < this.count; i++) {
      const rangeStart = this.#starts[i] ?? Infinity;
      if (rangeStart >= end) return;
      each(Math.max(start, rangeStart), Math.min(end, this.#ends[i] ?? 0));
    }
  }

  /** The first range whose end is past `id`, by binary search. */
  #firstEndingAfter(id: number): number {
    let low = 0;
    let high = this.count;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if ((this.#ends[middle] ?? 0) <= id) low = middle + 1;
      else high = middle;
    }
    return low;
  }
}

/** Tiles x0–x1, y0–y1 inclusive at one zoom. */
interface TileRect {
  readonly z: number;
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}

function tileRect(box: TileBox, z: number): TileRect {
  const n = 2 ** z;
  const clampTile = (value: number): number => Math.min(n - 1, Math.max(0, Math.floor(value)));
  return {
    z,
    x0: clampTile(((box.west + 180) / 360) * n),
    x1: clampTile(((box.east + 180) / 360) * n),
    y0: clampTile(mercatorY(box.north) * n),
    y1: clampTile(mercatorY(box.south) * n),
  };
}

/** A latitude's place down the Web Mercator square, 0 at the top, 1 at the bottom. */
function mercatorY(latitude: number): number {
  const radians = (Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, latitude)) * Math.PI) / 180;
  return (1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2;
}

/** Splits the zoom's square into aligned squares inside the rect, each one id range. */
function addBox(ranges: [number, number][], z: number, rect: TileRect): void {
  const zoomStart = zoomFirstId(z);
  const visit = (level: number, qx: number, qy: number): void => {
    const size = 2 ** level;
    const x0 = qx * size;
    const y0 = qy * size;
    const x1 = x0 + size - 1;
    const y1 = y0 + size - 1;
    if (x1 < rect.x0 || x0 > rect.x1 || y1 < rect.y0 || y0 > rect.y1) return;
    if (x0 >= rect.x0 && x1 <= rect.x1 && y0 >= rect.y0 && y1 <= rect.y1) {
      const tiles = size * size;
      const start = zoomStart + Math.floor(hilbertIndex(z, x0, y0) / tiles) * tiles;
      ranges.push([start, start + tiles]);
      return;
    }
    for (const [dx, dy] of CHILDREN) visit(level - 1, qx * 2 + dx, qy * 2 + dy);
  };
  visit(z, 0, 0);
}

const CHILDREN = [
  [0, 0],
  [0, 1],
  [1, 0],
  [1, 1],
] as const;

/** A tile's place along its zoom's Hilbert curve. */
function hilbertIndex(z: number, x: number, y: number): number {
  return zxyToTileId(z, x, y) - zoomFirstId(z);
}

/** The id of the first tile of a zoom: the count of every tile at the zooms below it. */
function zoomFirstId(z: number): number {
  return (4 ** z - 1) / 3;
}
