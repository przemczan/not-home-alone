import type { UpdateRunStep } from "@nothomealone/contracts";

/**
 * The server commands Settings › Updates hands the admin to copy
 * (docs/installation/decisions/0014-updates-screen.md): the install script's `nothomealone`
 * wrapper, its one-liner, or Compose for the container.
 */

/** Switches updating from Settings back on (docs/installation/decisions/0005-helper-service.md). */
export const updateFromUiOn = "sudo nothomealone update-from-ui on";

/** Finishes an interrupted run: completes the update or puts the version before back. */
export const recover = "sudo nothomealone update-recover";

/** Pulls the image on the Compose file's tag track. */
export const composePull = "docker compose pull";

/** Starts the service again on the image just pulled. */
export const composeUp = "docker compose up -d";

/** The install script's one-liner, which upgrades an install in place to the latest release. */
export function oneLiner(repository: string): string {
  return `curl -fsSL https://github.com/${repository}/releases/latest/download/install.sh | sudo bash`;
}

/** The steps a run goes through when it succeeds, in order; rolling back is outside them. */
export const UPDATE_STEP_COUNT = 5;

const stepNumbers = {
  downloading: 1,
  checking: 2,
  "backing-up": 3,
  installing: 4,
  restarting: 5,
  "rolling-back": null,
} as const satisfies Record<UpdateRunStep, number | null>;

/** The step's number, from 1 to 5, or null for rolling back, which no successful run takes. */
export function stepIndex(step: UpdateRunStep): number | null {
  return stepNumbers[step];
}
