/** Runs work against the repository atomically: all of it is kept, or none. */
export interface TransactionRunner {
  run<Result>(work: () => Result): Result;
}
