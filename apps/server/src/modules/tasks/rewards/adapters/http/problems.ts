import { problemTypes } from "@nothomealone/contracts";
import { HttpProblem } from "../../../../../platform/http/problems.ts";
import {
  InvalidPointsAdjustment,
  InvalidPointsCursor,
  InvalidReward,
  MemberNotFound,
  NotEnoughPoints,
  PurchaseAlreadyDecided,
  PurchaseNotFound,
  RewardNotFound,
  RewardsActionNotAllowed,
  RewardsError,
  RewardSwitchedOff,
} from "../../domain/errors.ts";

/** The problem answered for a rewards error; any other error is left as it is. */
export function problemOf(error: unknown): unknown {
  if (!(error instanceof RewardsError)) return error;
  if (
    error instanceof MemberNotFound ||
    error instanceof RewardNotFound ||
    error instanceof PurchaseNotFound
  ) {
    return new HttpProblem(404, problemTypes.notFound, { detail: error.message });
  }
  if (error instanceof RewardsActionNotAllowed) {
    return new HttpProblem(403, problemTypes.forbidden, { detail: error.message });
  }
  if (error instanceof NotEnoughPoints) {
    return new HttpProblem(409, problemTypes.notEnoughPoints, { detail: error.message });
  }
  if (error instanceof RewardSwitchedOff) {
    return new HttpProblem(409, problemTypes.rewardSwitchedOff, { detail: error.message });
  }
  if (error instanceof PurchaseAlreadyDecided) {
    return new HttpProblem(409, problemTypes.purchaseAlreadyDecided, { detail: error.message });
  }
  // The schemas check the amount and reason first, so this answers only a rule they lack.
  if (error instanceof InvalidPointsAdjustment) {
    return new HttpProblem(400, problemTypes.validationFailed, { reasons: [error.message] });
  }
  // The contract's schemas check a reward's texts and cost first, so this answers only a rule they lack.
  if (error instanceof InvalidReward) {
    return new HttpProblem(400, problemTypes.validationFailed, { reasons: [error.message] });
  }
  if (error instanceof InvalidPointsCursor) {
    return new HttpProblem(400, problemTypes.badRequest, { detail: error.message });
  }
  return error;
}

/** Runs a handler's work, answering a rewards error with its problem. */
export async function answeringProblems<Result>(
  work: () => Result | Promise<Result>,
): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    throw problemOf(error);
  }
}
