import { defineConfig } from "drizzle-kit";

// The platform's tables and every module's SQLite adapter tables, in one migration history.
export default defineConfig({
  dialect: "sqlite",
  schema: ["./src/platform/database/schema.ts", "./src/modules/*/adapters/sqlite/schema.ts"],
  out: "./drizzle",
});
