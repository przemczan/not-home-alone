import { LOCATE_ANSWER_WAIT_SECONDS, problemTypes } from "@nothomealone/contracts";
import { useCallback, useEffect, useState } from "react";
import { locateLocationMember } from "../../api/location.ts";
import { problemTypeOf } from "../../shell/errors.ts";

/** How long a phone has to answer a "Locate now" before the card says it hasn't. */
export const LOCATE_WAIT_MS = LOCATE_ANSWER_WAIT_SECONDS * 1000;

/** A "Locate now" asked of a member's phone, and the position the map had when it was. */
export interface LocateAsk {
  readonly askedAt: number;
  readonly positionAt: string | undefined;
}

/** Idle; waiting for the phone's answer; or the wait ran out without one. */
export type LocatePhase = "idle" | "locating" | "no-answer";

/** Which of the card's texts says why the phone couldn't be asked. */
export type LocateFailure = "noPhone" | "tooSoon" | "failed";

/**
 * Where a "Locate now" stands: a position newer than the one at the ask is the answer and ends it;
 * with none, the phone is being asked until the wait is up.
 */
export function locatePhase(
  ask: LocateAsk | undefined,
  latestAt: string | undefined,
  nowMs: number,
): LocatePhase {
  if (ask === undefined) return "idle";
  const answered =
    latestAt !== undefined &&
    (ask.positionAt === undefined || Date.parse(latestAt) > Date.parse(ask.positionAt));
  if (answered) return "idle";
  return nowMs - ask.askedAt >= LOCATE_WAIT_MS ? "no-answer" : "locating";
}

/** The text for a request the server refused or that failed. */
export function locateFailureOf(error: unknown): LocateFailure {
  switch (problemTypeOf(error)) {
    case problemTypes.noPhoneToReach:
      return "noPhone";
    case problemTypes.rateLimited:
      return "tooSoon";
    default:
      return "failed";
  }
}

export interface LocateNow {
  /** Where the member's "Locate now" stands, given their newest position's time. */
  readonly phaseOf: (memberId: string, latestAt: string | undefined) => LocatePhase;
  /** Why the member's phone couldn't be asked, if it couldn't. */
  readonly failureOf: (memberId: string) => LocateFailure | undefined;
  /** Asks the member's phone, which has the position at `positionAt` now. */
  readonly locate: (memberId: string, positionAt: string | undefined) => void;
}

/** The "Locate now" asks of this page, per member; a newer position or the wait's end moves them on. */
export function useLocateNow(): LocateNow {
  const [asks, setAsks] = useState<Readonly<Record<string, LocateAsk>>>({});
  const [failures, setFailures] = useState<Readonly<Record<string, LocateFailure>>>({});
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Wakes the page when an ask's wait is up, which no new position announces.
  useEffect(() => {
    const timers = Object.values(asks).map((ask) =>
      window.setTimeout(
        () => {
          setNowMs(Date.now());
        },
        Math.max(0, ask.askedAt + LOCATE_WAIT_MS - Date.now()),
      ),
    );
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [asks]);

  const locate = useCallback((memberId: string, positionAt: string | undefined) => {
    const askedAt = Date.now();
    setNowMs(askedAt);
    setAsks((current) => ({ ...current, [memberId]: { askedAt, positionAt } }));
    setFailures(({ [memberId]: _cleared, ...rest }) => rest);
    locateLocationMember(memberId).catch((error: unknown) => {
      setAsks(({ [memberId]: _dropped, ...rest }) => rest);
      setFailures((current) => ({ ...current, [memberId]: locateFailureOf(error) }));
    });
  }, []);

  return {
    phaseOf: (memberId, latestAt) => locatePhase(asks[memberId], latestAt, nowMs),
    failureOf: (memberId) => failures[memberId],
    locate,
  };
}
