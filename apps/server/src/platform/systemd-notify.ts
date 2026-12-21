import { execFile } from "node:child_process";
import type { Logger } from "./logger.ts";

export interface NotifyReadyOptions {
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly logger: Logger;
  /** The program that sends the notification; tests pass a stand-in. */
  readonly command?: string;
  readonly args?: readonly string[];
}

const NOTIFY_TIMEOUT_MS = 5_000;
/** How often a long start asks systemd for more time, and how much each time. */
const EXTEND_EVERY_MS = 20_000;
const EXTEND_BY_MICROSECONDS = 60_000_000;

/**
 * Tells systemd the service is ready (`Type=notify` in deploy/systemd/nothomealone.service). Node
 * can't send an AF_UNIX datagram without a native module, so this runs `systemd-notify --ready`,
 * which the unit's `NotifyAccess=all` lets speak for the service. Without `NOTIFY_SOCKET`, as
 * outside systemd, it does nothing. A failure is logged, never thrown: the server runs either way.
 */
export async function notifyReady({
  environment,
  logger,
  command = "systemd-notify",
  args = ["--ready"],
}: NotifyReadyOptions): Promise<void> {
  await notify({ environment, logger, command, args });
}

/**
 * Runs a start step that can outlast the unit's start timeout, such as moving the files to another
 * disk (`storage/files-folder-move.ts`), asking systemd for another minute every 20 seconds until
 * it ends (`EXTEND_TIMEOUT_USEC`), so the service isn't killed midway. Outside systemd it only runs
 * the step.
 */
export async function extendingStartTimeout<T>(
  options: Omit<NotifyReadyOptions, "args">,
  step: () => Promise<T>,
): Promise<T> {
  const extend = (): void => {
    void notify({ ...options, args: [`EXTEND_TIMEOUT_USEC=${String(EXTEND_BY_MICROSECONDS)}`] });
  };
  extend();
  const timer = setInterval(extend, EXTEND_EVERY_MS);
  try {
    return await step();
  } finally {
    clearInterval(timer);
  }
}

async function notify({
  environment,
  logger,
  command = "systemd-notify",
  args = [],
}: NotifyReadyOptions): Promise<void> {
  const socket = environment["NOTIFY_SOCKET"];
  if (socket === undefined || socket === "") return;
  await new Promise<void>((resolve) => {
    execFile(
      command,
      [...args],
      { env: { ...environment, NOTIFY_SOCKET: socket }, timeout: NOTIFY_TIMEOUT_MS, shell: false },
      (error) => {
        if (error !== null) {
          logger.warn({ err: error, command, args }, "Could not notify systemd");
        }
        resolve();
      },
    );
  });
}
