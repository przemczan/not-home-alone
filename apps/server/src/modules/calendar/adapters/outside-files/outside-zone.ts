import type { Temporal } from "temporal-polyfill";

/** A zone an outside event's times are in. */
export interface OutsideZone {
  /**
   * The moment of a wall-clock time. One a clock-forward gap skips moves on by the gap, and one a
   * clock-back repeats is its first, as Temporal's "compatible" has it.
   */
  momentOf(wallClock: Temporal.PlainDateTime): number;
  wallClockAt(moment: number): Temporal.PlainDateTime;
}
