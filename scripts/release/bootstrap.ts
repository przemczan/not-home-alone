// Renders the one-line installer, the release asset `install.sh`, from deploy/installer/bootstrap.sh:
// the repository it downloads from and the release signing keys it trusts are written into it, so
// it trusts nothing it downloads before checking it (docs/installation/install-script.md).
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { PinnedKey } from "./keys.ts";

export const bootstrapTemplate = fileURLToPath(
  new URL("../../deploy/installer/bootstrap.sh", import.meta.url),
);
/** The release asset's name. */
export const BOOTSTRAP_ASSET = "install.sh";

const REPOSITORY = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const PLACEHOLDER = /@@[A-Z_]+@@/g;

export class BootstrapError extends Error {
  override readonly name = "BootstrapError";
}

/** One `'<key id>' '<PEM>'` pair of the script's `PINNED_KEYS` array per key. */
function pinnedKeysArray(keys: readonly PinnedKey[]): string {
  return keys
    .map((key) => {
      const pem = key.publicKey.export({ format: "pem", type: "spki" }).toString().trimEnd();
      return `\n  '${key.id}' '${pem}'`;
    })
    .join("");
}

/**
 * The template with `@@REPOSITORY@@` and `@@PINNED_KEYS@@` replaced. Refuses a repository that
 * isn't `owner/name` and any placeholder left over; with no keys it renders a script that refuses
 * to run, as a local build pins none.
 */
export function renderBootstrap(
  template: string,
  keys: readonly PinnedKey[],
  repository: string,
): string {
  if (!REPOSITORY.test(repository)) {
    throw new BootstrapError(`The repository must be "owner/name", not "${repository}"`);
  }
  const rendered = template
    .replaceAll("@@REPOSITORY@@", repository)
    .replaceAll("@@PINNED_KEYS@@", pinnedKeysArray(keys));
  const left = [...new Set(rendered.match(PLACEHOLDER))];
  if (left.length > 0) {
    throw new BootstrapError(`The one-line installer still holds ${left.join(", ")}`);
  }
  return rendered;
}

export async function readBootstrapTemplate(): Promise<string> {
  return readFile(bootstrapTemplate, "utf8");
}
