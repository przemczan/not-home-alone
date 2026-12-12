import { fileURLToPath } from "node:url";

/** The committed OpenAPI file, which mobile clients are generated from (0006, 0015). */
export const OPENAPI_FILE = fileURLToPath(new URL("../openapi.json", import.meta.url));
