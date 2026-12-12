import { readFile } from "node:fs/promises";

/** The `key` of a parsed JSON object; throws, naming `path.key`, when it is missing. */
export function jsonField(value: unknown, key: string, path: string): unknown {
  if (typeof value !== "object" || value === null || !Object.hasOwn(value, key)) {
    throw new Error(`${path}.${key} is missing`);
  }
  const found: unknown = Reflect.get(value, key);
  return found;
}

export async function readJson(file: string | URL): Promise<unknown> {
  const parsed: unknown = JSON.parse(await readFile(file, "utf8"));
  return parsed;
}

/** The `version` of a package.json; `name` says whose in the error when it has none. */
export async function manifestVersion(file: string | URL, name: string): Promise<string> {
  const version = jsonField(await readJson(file), "version", name);
  if (typeof version !== "string") throw new Error(`${name}.version must be a string`);
  return version;
}
