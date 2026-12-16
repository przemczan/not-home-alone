/**
 * Fixes a copy of the server's OpenAPI document so the Kotlin client generator's output compiles
 * and decodes (docs/mobile-app/decisions/0004-generated-api-client.md): it drops
 * `additionalProperties: {}` from schemas that have `properties`, and turns number enums into
 * plain integers, dropping their `default`.
 *
 * Usage: node apps/mobile/scripts/fix-openapi.ts <input> <output>
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

type JsonObject = { [key: string]: JsonValue };

export interface FixCounts {
  readonly additionalProperties: number;
  readonly defaults: number;
  readonly integerEnums: number;
}

function isObject(value: JsonValue): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEmptyObject(value: JsonValue | undefined): boolean {
  return value !== undefined && isObject(value) && Object.keys(value).length === 0;
}

/** The schema's enum when it holds only numbers, else null. */
function numberEnum(schema: JsonObject): number[] | null {
  const values = schema["enum"];
  if (!Array.isArray(values) || values.length === 0) return null;
  const numbers = values.filter((value) => typeof value === "number");
  return numbers.length === values.length ? numbers : null;
}

/** Fixes one schema-like object in place, without looking at its children. */
function fixNode(node: JsonObject, counts: { -readonly [K in keyof FixCounts]: number }): void {
  if (isObject(node["properties"] ?? null) && isEmptyObject(node["additionalProperties"])) {
    delete node["additionalProperties"];
    counts.additionalProperties++;
  }
  const numbers = numberEnum(node);
  if (numbers === null) return;
  if ("default" in node) {
    delete node["default"];
    counts.defaults++;
  }
  if (numbers.every(Number.isInteger)) {
    delete node["enum"];
    node["type"] = "integer";
    counts.integerEnums++;
  }
}

function fixValue(value: JsonValue, counts: Parameters<typeof fixNode>[1]): JsonValue {
  if (Array.isArray(value)) return value.map((item) => fixValue(item, counts));
  if (!isObject(value)) return value;
  const copy: JsonObject = {};
  for (const [key, child] of Object.entries(value)) copy[key] = fixValue(child, counts);
  fixNode(copy, counts);
  return copy;
}

/** A fixed deep copy of the document, with how many of each fix it took. */
export function fixOpenApiCounted(document: unknown): { document: unknown; counts: FixCounts } {
  const counts = { additionalProperties: 0, defaults: 0, integerEnums: 0 };
  // A JSON round trip is the deep copy, and what the walk may assume: nothing but JSON values.
  const copy: JsonValue = JSON.parse(JSON.stringify(document));
  return { document: fixValue(copy, counts), counts };
}

export function fixOpenApi(document: unknown): unknown {
  return fixOpenApiCounted(document).document;
}

function main(): void {
  const [input, output] = process.argv.slice(2);
  if (input === undefined || output === undefined) {
    console.error("Usage: node apps/mobile/scripts/fix-openapi.ts <input> <output>");
    process.exitCode = 1;
    return;
  }
  const { document, counts } = fixOpenApiCounted(JSON.parse(readFileSync(input, "utf8")));
  mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
  writeFileSync(output, `${JSON.stringify(document, null, 2)}\n`);
  console.log(
    `Fixed ${counts.additionalProperties} additionalProperties, ${counts.defaults} defaults, ${counts.integerEnums} integer enums.`,
  );
}

if (import.meta.main) {
  main();
}
