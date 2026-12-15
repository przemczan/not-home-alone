import { RewardsActionNotAllowed } from "../domain/errors.ts";

/** Throws `RewardsActionNotAllowed` unless the rule allowed it. */
export function requireAllowed(allowed: boolean): void {
  if (!allowed) throw new RewardsActionNotAllowed();
}
