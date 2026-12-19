import { PbfWriter } from "pbf";

// Hand-built Mapbox Vector Tiles for the tests (https://github.com/mapbox/vector-tile-spec, 2.1):
// just points and lines with string properties, placed by latitude and longitude.

const EXTENT = 4096;

export interface TileAddress {
  readonly z: number;
  readonly x: number;
  readonly y: number;
}

/** A point feature or a line feature (a list of points), with its string properties. */
export interface TestFeature {
  readonly properties: Readonly<Record<string, string>>;
  readonly point?: readonly [latitude: number, longitude: number];
  readonly line?: readonly (readonly [latitude: number, longitude: number])[];
}

/** The tile under a point at zoom `z`, by the Web Mercator tiling. */
export function tileUnder(latitude: number, longitude: number, z: number): TileAddress {
  const [fx, fy] = worldPixel(latitude, longitude, z);
  return { z, x: Math.floor(fx), y: Math.floor(fy) };
}

/** Encodes one tile holding the layers, each a list of features. */
export function vectorTile(
  at: TileAddress,
  layers: Readonly<Record<string, readonly TestFeature[]>>,
): Uint8Array {
  const pbf = new PbfWriter();
  for (const [name, features] of Object.entries(layers)) {
    pbf.writeMessage(3, writeLayer, { at, name, features });
  }
  return pbf.finish();
}

interface LayerToWrite {
  readonly at: TileAddress;
  readonly name: string;
  readonly features: readonly TestFeature[];
}

function writeLayer(layer: LayerToWrite, pbf: PbfWriter): void {
  const keys: string[] = [];
  const values: string[] = [];
  pbf.writeVarintField(15, 2);
  pbf.writeStringField(1, layer.name);
  for (const feature of layer.features) {
    const tags = Object.entries(feature.properties).flatMap(([key, value]) => [
      indexIn(keys, key),
      indexIn(values, value),
    ]);
    pbf.writeMessage(2, writeFeature, { at: layer.at, feature, tags });
  }
  for (const key of keys) pbf.writeStringField(3, key);
  for (const value of values) pbf.writeMessage(4, writeStringValue, value);
  pbf.writeVarintField(5, EXTENT);
}

function writeStringValue(text: string, pbf: PbfWriter): void {
  pbf.writeStringField(1, text);
}

function writeFeature(
  {
    at,
    feature,
    tags,
  }: { readonly at: TileAddress; readonly feature: TestFeature; readonly tags: number[] },
  pbf: PbfWriter,
): void {
  pbf.writePackedVarint(2, tags);
  const points = feature.line ?? (feature.point === undefined ? [] : [feature.point]);
  pbf.writeVarintField(3, feature.line === undefined ? 1 : 2);
  pbf.writePackedVarint(4, geometry(at, points));
}

/** MoveTo the first point, then LineTo the rest, each as a zigzag delta from the one before. */
function geometry(at: TileAddress, points: readonly (readonly [number, number])[]): number[] {
  const commands: number[] = [];
  let cursor = { x: 0, y: 0 };
  points.forEach(([latitude, longitude], index) => {
    if (index === 0) commands.push(command(1, 1));
    if (index === 1) commands.push(command(2, points.length - 1));
    const [fx, fy] = worldPixel(latitude, longitude, at.z);
    const next = {
      x: Math.round((fx - at.x) * EXTENT),
      y: Math.round((fy - at.y) * EXTENT),
    };
    commands.push(zigzag(next.x - cursor.x), zigzag(next.y - cursor.y));
    cursor = next;
  });
  return commands;
}

function command(id: number, count: number): number {
  return (id & 0x7) | (count << 3);
}

function zigzag(value: number): number {
  return (value << 1) ^ (value >> 31);
}

function indexIn(list: string[], item: string): number {
  const found = list.indexOf(item);
  if (found !== -1) return found;
  list.push(item);
  return list.length - 1;
}

/** The point's place across the world at zoom `z`, in tiles. */
function worldPixel(latitude: number, longitude: number, z: number): [number, number] {
  const tiles = 2 ** z;
  const radians = (latitude * Math.PI) / 180;
  return [
    ((longitude + 180) / 360) * tiles,
    ((1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2) * tiles,
  ];
}
