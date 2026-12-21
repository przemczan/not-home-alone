import { execFile } from "node:child_process";
import type { Logger } from "../logger.ts";

/** Runs `systemctl` with these arguments and answers how it exited and what it printed. */
export type Systemctl = (
  args: readonly string[],
) => Promise<{ readonly exitCode: number; readonly stdout: string }>;

const SYSTEMCTL_TIMEOUT_MS = 30_000;

export const runSystemctl: Systemctl = async (args) =>
  new Promise((resolve) => {
    execFile("systemctl", [...args], { timeout: SYSTEMCTL_TIMEOUT_MS }, (error, stdout) => {
      const exitCode = error === null ? 0 : typeof error.code === "number" ? error.code : 1;
      resolve({ exitCode, stdout });
    });
  });

/** The states systemctl is-active prints for a unit that runs or is about to. */
const BUSY_UNIT_STATES: ReadonlySet<string> = new Set([
  "active",
  "activating",
  "deactivating",
  "reloading",
]);

/**
 * Starts a unit without waiting for it, as polkit lets the service user; answers whether systemd
 * took the start, and logs why not.
 */
export async function startUnit(
  systemctl: Systemctl,
  unit: string,
  logger: Logger,
): Promise<boolean> {
  try {
    const { exitCode } = await systemctl(["--no-ask-password", "--no-block", "start", unit]);
    if (exitCode === 0) return true;
    logger.error({ exitCode }, `systemctl couldn't start ${unit}`);
  } catch (error) {
    logger.error({ err: error }, `systemctl couldn't start ${unit}`);
  }
  return false;
}

/**
 * Whether any of the units runs or is about to. Unknown counts as busy, so a run that may still go
 * on is never called interrupted.
 */
export async function anyUnitBusy(
  systemctl: Systemctl,
  units: readonly string[],
  logger: Logger,
): Promise<boolean> {
  try {
    const { exitCode, stdout } = await systemctl(["is-active", ...units]);
    const states = stdout
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "");
    // One state per unit, or systemctl couldn't tell: it timed out, or systemd didn't answer.
    if (states.length !== units.length) {
      logger.warn({ exitCode, stdout, units }, "systemctl couldn't tell whether the units run");
      return true;
    }
    return states.some((state) => BUSY_UNIT_STATES.has(state));
  } catch (error) {
    logger.warn({ err: error, units }, "Couldn't ask systemd whether the units run");
    return true;
  }
}
