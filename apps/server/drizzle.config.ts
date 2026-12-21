import { defineConfig } from "drizzle-kit";

// The platform's tables and every module's SQLite adapter tables, in one migration history.
export default defineConfig({
  dialect: "sqlite",
  schema: ["./src/platform/database/schema.ts", "./src/modules/*/adapters/sqlite/schema.ts"],
  out: "./drizzle",
  // A timestamp tag, so two branches can't make the same one; see
  // docs/architecture/decisions/0021-migration-tags-and-snapshot-chain.md.
  migrations: { prefix: "timestamp" },
});
