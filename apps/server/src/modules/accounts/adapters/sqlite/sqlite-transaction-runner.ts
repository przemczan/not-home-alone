import type { Sqlite } from "../../../../platform/database/open.ts";
import type { TransactionRunner } from "../../ports/transaction-runner.ts";

/**
 * Runs work in one SQLite transaction on the connection the repositories share, so their writes in
 * it are kept or rolled back together; an error thrown in the work rolls them back.
 */
export class SqliteTransactionRunner implements TransactionRunner {
  readonly #sqlite: Sqlite;

  constructor(sqlite: Sqlite) {
    this.#sqlite = sqlite;
  }

  run<Result>(work: () => Result): Result {
    return this.#sqlite.transaction(work).immediate();
  }
}
