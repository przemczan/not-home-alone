import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const PORT = 8471;

/**
 * The instance's origin. `localhost`, not 127.0.0.1: Chromium keeps the `__Host-` session cookie,
 * which is Secure, over plain HTTP only there.
 */
export const ORIGIN = `http://localhost:${String(PORT)}`;

/** The family's name, which the journey test gives at set-up. */
export const FAMILY_NAME = "Kowalscy";

/** The headers the web app sends with a data-changing request. */
export const apiHeaders = { origin: ORIGIN, "x-nha-request": "1" } as const;

/** The server's data folder, which playwright.config.ts makes. */
export function dataDirectory(): string {
  const directory = process.env["E2E_DATA_DIR"];
  if (directory === undefined) throw new Error("E2E_DATA_DIR is not set: run through Playwright");
  return directory;
}

/** Runs `pnpm setup-link` on the server's data folder, as the installer does, and answers its output. */
export function printSetupLink(): string {
  return runServerCommand(["setup-link"]);
}

/** Runs `pnpm reset-admin <username>` on the server's data folder and answers its output. */
export function printAdminResetLink(username: string): string {
  return runServerCommand(["reset-admin", username]);
}

function runServerCommand(command: readonly string[]): string {
  return execFileSync("pnpm", ["--silent", ...command], {
    env: { ...process.env, DATA_DIR: dataDirectory(), PUBLIC_ORIGIN: ORIGIN, LOG_LEVEL: "warn" },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

export interface Credentials {
  readonly username: string;
  readonly password: string;
}

const firstAdminFile = (): string => join(dataDirectory(), "e2e-first-admin.json");

/** Kept by the journey test, which makes the instance's one admin, for the tests after it. */
export function saveFirstAdmin(credentials: Credentials): void {
  writeFileSync(firstAdminFile(), JSON.stringify(credentials));
}

export function firstAdmin(): Credentials {
  const saved: unknown = JSON.parse(readFileSync(firstAdminFile(), "utf8"));
  if (!isCredentials(saved)) throw new Error("The journey test kept no first admin");
  return saved;
}

function isCredentials(value: unknown): value is Credentials {
  return (
    typeof value === "object" &&
    value !== null &&
    "username" in value &&
    typeof value.username === "string" &&
    "password" in value &&
    typeof value.password === "string"
  );
}
