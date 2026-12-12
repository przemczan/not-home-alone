/** Runs work against the repositories atomically: all of it is kept, or none. */
export interface TransactionRunner {
  run<Result>(work: () => Result): Result;
}
