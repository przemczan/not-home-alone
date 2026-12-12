import type { Clock } from "../platform/clock.ts";

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** A clock that stands still until a test moves it. */
export class FakeClock implements Clock {
  #now: number;

  constructor(start: Date | string = "2026-03-01T09:00:00.000Z") {
    this.#now = new Date(start).getTime();
  }

  now(): Date {
    return new Date(this.#now);
  }

  advance(by: { readonly ms?: number; readonly minutes?: number; readonly days?: number }): void {
    this.#now += (by.ms ?? 0) + (by.minutes ?? 0) * MINUTE_MS + (by.days ?? 0) * DAY_MS;
  }

  set(to: Date | string): void {
    this.#now = new Date(to).getTime();
  }
}
