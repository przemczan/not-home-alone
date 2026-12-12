import { pino, type DestinationStream, type Logger as PinoLogger } from "pino";
import type { LogLevel } from "./config.ts";

export type Logger = PinoLogger;

/** JSON lines to stdout, which journald collects (docs/installation/install-script.md). */
export function createLogger(level: LogLevel, destination?: DestinationStream): Logger {
  return destination === undefined ? pino({ level }) : pino({ level }, destination);
}
