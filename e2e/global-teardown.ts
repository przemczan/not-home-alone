import { rm } from "node:fs/promises";

/** Removes the data folder playwright.config.ts made for the server under test. */
export default async function globalTeardown(): Promise<void> {
  const dataDirectory = process.env["E2E_DATA_DIR"];
  if (dataDirectory !== undefined) await rm(dataDirectory, { recursive: true, force: true });
}
