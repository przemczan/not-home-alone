// The helper syncs each file it writes, so it survives a power cut. No test can cut the power, and
// on a busy disk one sync can take seconds, which would time the tests out: they don't wait for it.
import { open } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// Node doesn't export the class of its file handles, so a handle's prototype stands for it.
const handle = await open(fileURLToPath(import.meta.url), "r");
const fileHandles: unknown = Object.getPrototypeOf(handle);
await handle.close();

if (typeof fileHandles !== "object" || fileHandles === null || !("sync" in fileHandles)) {
  throw new Error("Node's file handles have no sync to skip");
}
fileHandles.sync = () => Promise.resolve();
