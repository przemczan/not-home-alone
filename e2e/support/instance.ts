import { execFileSync } from "node:child_process";
import { openSync, closeSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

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

/** Runs `pnpm setup-link` (the built server's CLI) on the server's data folder, as the installer does, and answers its output. */
export function printSetupLink(): string {
  return runServerCommand(["setup-link"]);
}

/** Runs `pnpm reset-admin <username>` (the built server's CLI) on the server's data folder and answers its output. */
export function printAdminResetLink(username: string): string {
  return runServerCommand(["reset-admin", username]);
}

/** The built server's CLI, which `pnpm setup-link` and `pnpm reset-admin` run. */
const serverCli = join(import.meta.dirname, "..", "..", "apps", "server", "dist", "cli.js");

function runServerCommand(command: readonly string[]): string {
  return execFileSync(process.execPath, [serverCli, ...command], {
    env: { ...process.env, DATA_DIR: dataDirectory(), PUBLIC_ORIGIN: ORIGIN, LOG_LEVEL: "warn" },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

export interface Credentials {
  readonly username: string;
  readonly password: string;
}

/**
 * The instance's first admin, as the journey test made them: their credentials, their authenticator
 * app's setup key and the recovery codes they have left, and the last time step a code of their app
 * signed in with, as the server refuses a code of that step or an earlier one again.
 */
export interface FirstAdmin extends Credentials {
  readonly setupKey: string;
  readonly recoveryCodes: readonly string[];
  readonly lastUsedStep: number | null;
}

const firstAdminFile = (): string => join(dataDirectory(), "e2e-first-admin.json");
const firstAdminLock = (): string => join(dataDirectory(), "e2e-first-admin.lock");

/** Kept by the journey test, which makes the instance's one admin, for the tests after it. */
export function saveFirstAdmin(admin: FirstAdmin): void {
  writeFileSync(firstAdminFile(), JSON.stringify(admin));
}

export function firstAdmin(): FirstAdmin {
  const saved: unknown = JSON.parse(readFileSync(firstAdminFile(), "utf8"));
  if (!isFirstAdmin(saved)) throw new Error("The journey test kept no first admin");
  return saved;
}

/** A lock held longer than this was left by a worker that stopped while holding it. */
const STALE_LOCK_MS = 120_000;

/**
 * Runs `use` with the first admin as kept, alone among every worker, and keeps what it answers:
 * each second-factor sign-in uses up a time step or a recovery code, which no other may use again.
 */
export async function withFirstAdmin<Result>(
  use: (admin: FirstAdmin) => Promise<{ readonly admin: FirstAdmin; readonly result: Result }>,
): Promise<Result> {
  const lock = firstAdminLock();
  for (;;) {
    try {
      closeSync(openSync(lock, "wx"));
      break;
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
      try {
        if (Date.now() - statSync(lock).mtimeMs > STALE_LOCK_MS) rmSync(lock, { force: true });
      } catch {
        // Released meanwhile.
      }
      await sleep(50);
    }
  }
  try {
    const { admin, result } = await use(firstAdmin());
    saveFirstAdmin(admin);
    return result;
  } finally {
    rmSync(lock, { force: true });
  }
}

function isFirstAdmin(value: unknown): value is FirstAdmin {
  return (
    typeof value === "object" &&
    value !== null &&
    "username" in value &&
    typeof value.username === "string" &&
    "password" in value &&
    typeof value.password === "string" &&
    "setupKey" in value &&
    typeof value.setupKey === "string" &&
    "recoveryCodes" in value &&
    Array.isArray(value.recoveryCodes) &&
    "lastUsedStep" in value &&
    (value.lastUsedStep === null || typeof value.lastUsedStep === "number")
  );
}
