// Writes openapi.json from the route table, formatted as Prettier formats it, so format:check
// passes on the file as written. Run it with `pnpm openapi` after changing a route.
import { writeFile } from "node:fs/promises";
import { format, resolveConfig } from "prettier";
import { OPENAPI_FILE } from "../src/openapi-file.ts";
import { openApiDocument } from "../src/openapi.ts";
import { routeTable } from "../src/route-table.ts";

const prettierOptions = await resolveConfig(OPENAPI_FILE);
const text = await format(JSON.stringify(openApiDocument(routeTable)), {
  ...prettierOptions,
  filepath: OPENAPI_FILE,
});
await writeFile(OPENAPI_FILE, text);
