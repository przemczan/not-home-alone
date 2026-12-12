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
  const socket = environment["NOTIFY_SOCKET"];
  if (socket === undefined || socket === "") return;
  await new Promise<void>((resolve) => {
    execFile(
      command,
      [...args],
      { env: { ...environment, NOTIFY_SOCKET: socket }, timeout: NOTIFY_TIMEOUT_MS, shell: false },
      (error) => {
        if (error !== null) {
          logger.warn({ err: error, command }, "Could not tell systemd the server is ready");
        }
        resolve();
      },
    );
  });
}
