/**
 * Fixes a copy of the server's OpenAPI document so the Kotlin client generator's output compiles
 * and decodes (docs/mobile-app/decisions/0004-generated-api-client.md): it drops
 * `additionalProperties: {}` from schemas that have `properties`, turns number enums into
 * plain integers, dropping their `default`, turns a parameter's union of strings into one
 * string, as the generator wraps the union in a class that a query string can't hold (a union of number
 * `const`s counts as a number enum), and marks
 * an integer whose range goes past 32 bits as `int64`, as the generator types every other
 * integer as a Kotlin `Int`, which can't decode a size over 2 GB. It also opens the SSO provider kind
 * (`google`, `github`, …, `oidc`) into a plain string: the server may add kinds, and the generator's
 * multiplatform enums fail to decode a value they don't know (its `enumUnknownDefaultCase` option is
 * ignored by the `multiplatform` library), which would fail the whole answer; the app reads a kind it
 * doesn't know as a generic provider. It opens the purposes a phone sends its location for
 * (`sendFor`) the same way, as an app ignores a purpose it doesn't know. And it drops an object schema's object `default`, which the
 * generator writes into Kotlin as JSON text that doesn't compile; the property then defaults to null,
 * which kotlinx.serialization leaves out of a request as it does any default.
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
  readonly stringUnions: number;
  readonly longIntegers: number;
  readonly providerKinds: number;
  readonly sendPurposes: number;
  readonly objectDefaults: number;
}

/** The values that mark an enum as the SSO provider kind, whatever kinds it holds besides. */
const SSO_PROVIDER_KINDS = ["google", "github", "oidc"];

/** The values that mark an enum as a location send purpose, whatever purposes it holds besides. */
const SEND_PURPOSES = ["own-reminders", "connections"];

const INT32_MIN = -(2 ** 31);
const INT32_MAX = 2 ** 31 - 1;

function isObject(value: JsonValue): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEmptyObject(value: JsonValue | undefined): boolean {
  return value !== undefined && isObject(value) && Object.keys(value).length === 0;
}

/**
 * The schema's enum when it holds only numbers, else null: an `enum`, or a union (`anyOf` or `oneOf`) of
 * `const`s, as zod writes a union of literals, which the generator would make an enum of `"7.0"`s that
 * can't decode `7`.
 */
function numberEnum(schema: JsonObject): number[] | null {
  const values = schema["enum"] ?? constUnion(schema);
  if (!Array.isArray(values) || values.length === 0) return null;
  const numbers = values.filter((value) => typeof value === "number");
  return numbers.length === values.length ? numbers : null;
}

/** The values of a union (`anyOf` or `oneOf`) whose every option is only a `const` and its type, else undefined. */
function constUnion(schema: JsonObject): JsonValue[] | undefined {
  const options = schema["anyOf"] ?? schema["oneOf"];
  if (!Array.isArray(options)) return undefined;
  const values: JsonValue[] = [];
  for (const option of options) {
    if (!isObject(option) || option["const"] === undefined) return undefined;
    if (Object.keys(option).some((key) => key !== "const" && key !== "type")) return undefined;
    values.push(option["const"]);
  }
  return values;
}

/** Whether the schema is a union (`anyOf` or `oneOf`) whose every option is a string. */
function isStringUnion(schema: JsonObject): boolean {
  const options = schema["anyOf"] ?? schema["oneOf"];
  return (
    Array.isArray(options) &&
    options.length > 0 &&
    options.every((option) => isObject(option) && option["type"] === "string")
  );
}

/** Whether the schema is a string enum holding all of `members`. */
function isStringEnumWith(schema: JsonObject, members: readonly string[]): boolean {
  const values = schema["enum"];
  return (
    schema["type"] === "string" &&
    Array.isArray(values) &&
    members.every((member) => values.includes(member))
  );
}

/**
 * Whether the schema is an integer without a format whose bounds go past 32 bits, as Zod's `.int()`
 * bounds an integer by the safe integers.
 */
function isLongInteger(schema: JsonObject): boolean {
  if (schema["type"] !== "integer" || "format" in schema) return false;
  const minimum = schema["minimum"];
  const maximum = schema["maximum"];
  return (
    (typeof minimum === "number" && minimum < INT32_MIN) ||
    (typeof maximum === "number" && maximum > INT32_MAX)
  );
}

/**
 * Turns a parameter's union of strings, such as a folder's id or `none`, into one string: the
 * generator sends a union's wrapper class by its `toString()`, never by the string it holds.
 */
function fixParameter(node: JsonObject, counts: { -readonly [K in keyof FixCounts]: number }) {
  const schema = node["schema"];
  if (typeof node["in"] !== "string" || schema === undefined || !isObject(schema)) return;
  if (!isStringUnion(schema)) return;
  const description = schema["description"];
  node["schema"] = {
    type: "string",
    ...(typeof description === "string" ? { description } : {}),
  };
  counts.stringUnions++;
}

/** Fixes one schema-like object in place, without looking at its children. */
function fixNode(node: JsonObject, counts: { -readonly [K in keyof FixCounts]: number }): void {
  fixParameter(node, counts);
  if (isObject(node["properties"] ?? null) && isEmptyObject(node["additionalProperties"])) {
    delete node["additionalProperties"];
    counts.additionalProperties++;
  }
  if (isLongInteger(node)) {
    node["format"] = "int64";
    counts.longIntegers++;
  }
  if (node["type"] === "object" && isObject(node["default"] ?? null)) {
    delete node["default"];
    counts.objectDefaults++;
  }
  if (isStringEnumWith(node, SSO_PROVIDER_KINDS)) {
    delete node["enum"];
    counts.providerKinds++;
  }
  if (isStringEnumWith(node, SEND_PURPOSES)) {
    delete node["enum"];
    counts.sendPurposes++;
  }
  const numbers = numberEnum(node);
  if (numbers === null) return;
  if ("default" in node) {
    delete node["default"];
    counts.defaults++;
  }
  if (numbers.every(Number.isInteger)) {
    delete node["enum"];
    delete node["anyOf"];
    delete node["oneOf"];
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
  const counts = {
    additionalProperties: 0,
    defaults: 0,
    integerEnums: 0,
    stringUnions: 0,
    longIntegers: 0,
    providerKinds: 0,
    sendPurposes: 0,
    objectDefaults: 0,
  };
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
    `Fixed ${counts.additionalProperties} additionalProperties, ${counts.defaults} defaults, ${counts.integerEnums} integer enums, ${counts.stringUnions} string unions, ${counts.longIntegers} 64-bit integers, ${counts.providerKinds} SSO provider kinds, ${counts.sendPurposes} send purposes, ${counts.objectDefaults} object defaults.`,
  );
}

if (import.meta.main) {
  main();
}
