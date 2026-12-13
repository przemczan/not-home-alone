import { isVersion } from "../protocol.ts";

function parts(version: string): [number, number, number] {
  if (!isVersion(version)) throw new RangeError(`${String(version)} is not X.Y.Z`);
  const [major = 0, minor = 0, patch = 0] = version.split(".").map(Number);
  return [major, minor, patch];
}

/** Below zero when `left` is older than `right`, zero when equal, above zero when newer. */
export function compareVersions(left: string, right: string): number {
  const a = parts(left);
  const b = parts(right);
  for (let index = 0; index < 3; index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}
