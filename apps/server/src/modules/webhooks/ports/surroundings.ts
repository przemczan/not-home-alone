/** What the webhooks need of the instance around them. */

export interface Clock {
  now(): Date;
}

export interface TransactionRunner {
  /** Runs work atomically: all of it is kept, or none. */
  run<Result>(work: () => Result): Result;
  /** Runs the action once the open transaction has committed, or now when none is open. */
  afterCommit(action: () => void): void;
}

export interface ModuleSwitches {
  isOn(moduleKey: string): boolean;
}

/** The members' choice that others may know when they are home. */
export interface HomeOrAwayChoice {
  mayKnowWhenHome(memberId: string): boolean;
  /** Tells the members who chose it that one more webhook may know; never throws. */
  connectionMayKnow(webhook: { readonly id: string; readonly name: string }): void;
}

export interface AdminAlerts {
  /** Never throws. */
  webhookSwitchedOff(webhook: { readonly name: string; readonly reason: "gone" | "failing" }): void;
}
