import type { Sqlite } from "./open.ts";

/**
 * Runs work in one SQLite transaction on the shared connection, and holds back what must wait for
 * its commit, such as a live event (docs/architecture/decisions/0022-webhooks-and-connections.md).
 */
export class Transactions {
  readonly #sqlite: Sqlite;
  /** What runs after the commit, in the order it was asked for. */
  readonly #waiting: (() => void)[] = [];
  #depth = 0;

  constructor(sqlite: Sqlite) {
    this.#sqlite = sqlite;
  }

  /** Whether work is running in a transaction this runner opened. */
  get isOpen(): boolean {
    return this.#depth > 0;
  }

  /**
   * Keeps the work's writes together, or rolls them back when it throws. Inside another `run` it is
   * a part of that one: rolled back alone when it throws, committed only with it.
   */
  run<Result>(work: () => Result): Result {
    const waitingBefore = this.#waiting.length;
    this.#depth += 1;
    let result: Result;
    try {
      result = this.#sqlite.transaction(work).immediate();
    } catch (error) {
      this.#waiting.length = waitingBefore;
      throw error;
    } finally {
      this.#depth -= 1;
    }
    if (this.#depth === 0) for (const action of this.#waiting.splice(0)) action();
    return result;
  }

  /** Runs the action once the open transaction has committed, or now when none is open. */
  afterCommit(action: () => void): void {
    if (this.isOpen) this.#waiting.push(action);
    else action();
  }
}
