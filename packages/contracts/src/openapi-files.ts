import { fileURLToPath } from "node:url";
import type { ApiVersionName } from "./api-versions.ts";

/**
 * The committed OpenAPI file of each API version the server serves (0006, 0015): one entry per
 * version, so a `v2` adds its own. Kept out of the package's main entry, which the web app bundles,
 * and shipped in the package itself, so the released server finds it beside its `dist`.
 */
export const openApiFiles = {
  v1: fileURLToPath(new URL("../openapi.json", import.meta.url)),
} as const satisfies Readonly<Partial<Record<ApiVersionName, string>>>;
