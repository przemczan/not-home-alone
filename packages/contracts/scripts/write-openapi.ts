// Writes openapi.json from the route table, formatted as Prettier formats it, so format:check
// passes on the file as written. Run it with `pnpm openapi` after changing a route.
import { writeFile } from "node:fs/promises";
import { format, resolveConfig } from "prettier";
import { openApiFiles } from "../src/openapi-files.ts";
import { openApiDocument } from "../src/openapi.ts";
import { routeTable } from "../src/route-table.ts";

const prettierOptions = await resolveConfig(openApiFiles.v1);
const text = await format(JSON.stringify(openApiDocument(routeTable)), {
  ...prettierOptions,
  filepath: openApiFiles.v1,
});
await writeFile(openApiFiles.v1, text);
