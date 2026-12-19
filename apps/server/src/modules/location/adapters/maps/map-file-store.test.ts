import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installMapFile, WARSAW_MAP_FILE } from "./map-file.fixtures.ts";
import { MapFileStore } from "./map-file-store.ts";

describe("MapFileStore", () => {
  let dataDir: string;
  let folder: string;
  let store: MapFileStore;
  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), "nothomealone-maps-"));
    folder = join(dataDir, "maps");
    store = new MapFileStore(folder);
  });
  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it("has no map file before the first install, the folder missing or empty", async () => {
    expect(store.current()).toBeUndefined();
    store.sweep();
    await mkdir(folder);
    expect(store.current()).toBeUndefined();
  });

  it("gives a fresh path in the folder, made first, that doesn't exist", () => {
    const first = store.newFilePath();
    const second = store.newFilePath();
    expect(dirname(first)).toBe(folder);
    expect(existsSync(folder)).toBe(true);
    expect(basename(first)).toMatch(/^map-[0-9a-f-]{36}\.pmtiles$/);
    expect(second).not.toBe(first);
    expect(existsSync(first)).toBe(false);
  });

  it("records the installed file in map.json, then deletes the one before", async () => {
    const first = await installMapFile(store, new Uint8Array([1, 2, 3]));
    expect(store.current()).toEqual(first);
    expect(JSON.parse(await readFile(join(folder, "map.json"), "utf8"))).toEqual(first);

    const second = await installMapFile(store, new Uint8Array([4, 5]), {
      ...WARSAW_MAP_FILE,
      buildDate: "2027-01-15",
    });
    expect(store.current()).toEqual(second);
    expect((await readdir(folder)).toSorted()).toEqual([second.fileName, "map.json"].toSorted());
  });

  it("refuses a record that isn't a map file's", async () => {
    await expect(
      store.install({ ...WARSAW_MAP_FILE, fileName: "../escape.pmtiles" }),
    ).rejects.toThrow("fileName");
    expect(store.current()).toBeUndefined();
  });

  it("reads a malformed map.json as no map file", async () => {
    await mkdir(folder);
    await writeFile(join(folder, "map.json"), "{ not json");
    expect(store.current()).toBeUndefined();
    await writeFile(join(folder, "map.json"), JSON.stringify({ fileName: "map-x.pmtiles" }));
    expect(store.current()).toBeUndefined();
  });

  it("sweeps what a stopped download left and every map file map.json doesn't name", async () => {
    const installed = await installMapFile(store, new Uint8Array([1]));
    const stray = store.newFilePath();
    await writeFile(stray, "an older file");
    await writeFile(`${store.newFilePath()}.part`, "half a download");
    await writeFile(join(folder, "map.json.part"), "{");

    store.sweep();

    expect((await readdir(folder)).toSorted()).toEqual([installed.fileName, "map.json"].toSorted());
    expect(store.current()).toEqual(installed);
  });

  it("sweeps no map file while map.json can't be read, as one of them may be in use", async () => {
    const installed = await installMapFile(store, new Uint8Array([1]));
    await writeFile(join(folder, "map.json"), JSON.stringify({ fileName: installed.fileName }));
    await writeFile(`${store.newFilePath()}.part`, "half a download");

    store.sweep();

    expect((await readdir(folder)).toSorted()).toEqual([installed.fileName, "map.json"].toSorted());
  });

  it("deletes the new file and keeps the one before when the install fails", async () => {
    const installed = await installMapFile(store, new Uint8Array([1]));
    const path = store.newFilePath();
    await writeFile(path, "a new file");
    await mkdir(join(folder, "map.json.part"));

    await expect(store.install({ ...WARSAW_MAP_FILE, fileName: basename(path) })).rejects.toThrow(
      "EISDIR",
    );

    expect(store.current()).toEqual(installed);
    expect((await readdir(folder)).toSorted()).toEqual([installed.fileName, "map.json"].toSorted());
  });
});
