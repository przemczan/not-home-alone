import { REWARDS_MODULE_KEY } from "@nothomealone/contracts";

// Here rather than in the rewards surface, as Tasks links to them too. Plain strings: the router's
// types know the platform's routes alone (src/router.tsx), so a surface's own paths can't be
// checked at build time anyway.

/** The rewards and purchases. */
export const rewardsPath: string = `/${REWARDS_MODULE_KEY}`;

/** The points totals and history. */
export const pointsPath: string = `${rewardsPath}/points`;
