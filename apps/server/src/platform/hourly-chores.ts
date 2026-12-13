import type { Logger } from "./logger.ts";

const HOUR_MS = 60 * 60 * 1000;

/** Work the server does on its own every hour, such as deleting what is past its time. */
export interface HourlyChore {
  /** What the chore does, for the log. */
  readonly name: string;
  /** May answer a promise, whose rejection is logged as a throw is. */
  run(): void | Promise<void>;
}

export interface HourlyChoresDependencies {
  readonly chores: readonly HourlyChore[];
  readonly logger: Logger;
  /** How often to run them; hourly by default. */
  readonly everyMs?: number;
}

/**
 * Runs each chore at start and then every hour. A chore that fails, by throwing or by rejecting, is
 * logged, and the others still run; the next round tries it again. An async chore isn't waited
 * for. The timer doesn't keep the process alive; {@link HourlyChores.stop} clears it.
 */
export class HourlyChores {
  readonly #dependencies: HourlyChoresDependencies;
  #timer: NodeJS.Timeout | undefined;

  constructor(dependencies: HourlyChoresDependencies) {
    this.#dependencies = dependencies;
  }

  start(): void {
    this.runAll();
    this.#timer = setInterval(() => {
      this.runAll();
    }, this.#dependencies.everyMs ?? HOUR_MS);
    this.#timer.unref();
  }

  stop(): void {
    clearInterval(this.#timer);
    this.#timer = undefined;
  }

  runAll(): void {
    const { chores, logger } = this.#dependencies;
    const logFailure = (chore: HourlyChore, error: unknown): void => {
      logger.error({ err: error, chore: chore.name }, "An hourly chore failed");
    };
    for (const chore of chores) {
      try {
        const running = chore.run();
        if (running instanceof Promise) {
          running.catch((error: unknown) => {
            logFailure(chore, error);
          });
        }
      } catch (error) {
        logFailure(chore, error);
      }
    }
  }
}
