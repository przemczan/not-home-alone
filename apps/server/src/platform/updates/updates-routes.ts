import {
  MAIN_BRANCH,
  problemTypes,
  updatesRoutes,
  type UpdateRun as UpdateRunAnswer,
  type Updates,
} from "@nothomealone/contracts";
import { HttpProblem } from "../http/problems.ts";
import { auditOriginOf } from "../http/request-context.ts";
import { handle, type RouteHandlers } from "../http/routes.ts";
import { BranchMigrationsMissing, BranchSwitchFailed } from "./branch-switch.ts";
import type { ReleaseCheck } from "./release-check.ts";
import {
  NotLatest,
  NotNewer,
  SameCommit,
  UpdateInProgress,
  UpdateUnavailable,
  type UpdateRun,
  type UpdateService,
} from "./update-service.ts";

/**
 * The handlers of Settings › Updates' install (docs/installation/decisions/0014-updates-screen.md):
 * the last run, and Install update, which answers once the download has started. Only the latest
 * release the check kept can be installed, so a stale screen or a crafted request can't install
 * an older one; in git mode, only the branch's latest commit the git check found.
 */
export function createUpdatesHandlers(
  updates: UpdateService,
  releaseCheck: Pick<ReleaseCheck, "latest">,
): RouteHandlers {
  const answer = async (run: UpdateRun | null): Promise<Updates> => ({
    availability: await updates.availability(),
    run: run === null ? null : runAnswer(run),
  });

  return {
    ...handle(updatesRoutes.getUpdateRun, async () => ({
      status: 200,
      body: await answer(await updates.status()),
    })),
    ...handle(updatesRoutes.installUpdate, async ({ body }, context) => {
      if (context.caller === null) throw new Error("An admin route ran without a caller");
      let tag: string | null = null;
      // In git mode the service holds the version to head.json's itself.
      if (updates.source().kind === "release") {
        const latest = releaseCheck.latest();
        if (latest?.version !== body.version) throw notLatest();
        tag = latest.tag;
      }
      try {
        const run = await updates.request({
          version: body.version,
          tag,
          memberId: context.caller.memberId,
          origin: auditOriginOf(context),
        });
        return { status: 202, body: await answer(run) };
      } catch (error) {
        const refusal = refusalOf(error);
        if (refusal === undefined) throw error;
        throw refusal;
      }
    }),
  };
}

function notLatest(): HttpProblem {
  return new HttpProblem(409, problemTypes.updateNotLatest, {
    detail: "Only the latest release the check found can be installed; check for updates again.",
  });
}

/** The problem a refused install or branch switch answers; undefined for any other error. */
export function refusalOf(error: unknown): HttpProblem | undefined {
  if (error instanceof NotLatest) return notLatest();
  if (error instanceof BranchMigrationsMissing) {
    return new HttpProblem(409, problemTypes.branchMigrationsMissing, {
      detail:
        error.branch === MAIN_BRANCH
          ? `The database ran migrations ${MAIN_BRANCH} doesn't have yet, from the branch it is on; switch to ${MAIN_BRANCH} once they are merged.`
          : `${error.branch} lacks migrations the database ran, so its build couldn't open the database.`,
    });
  }
  if (error instanceof BranchSwitchFailed) {
    return new HttpProblem(409, problemTypes.branchSwitchFailed, { detail: error.message });
  }
  if (error instanceof SameCommit) {
    return new HttpProblem(409, problemTypes.updateSameCommit, {
      detail: "The branch's latest commit is the one running; check for updates again.",
    });
  }
  if (error instanceof UpdateInProgress) {
    return new HttpProblem(409, problemTypes.updateInProgress, {
      detail: "An update is running; wait for its result.",
    });
  }
  if (error instanceof NotNewer) {
    return new HttpProblem(409, problemTypes.updateNotNewer, {
      detail: "Only a release newer than the one running can be installed.",
    });
  }
  if (error instanceof UpdateUnavailable) {
    return new HttpProblem(409, problemTypes.updatesUnavailable, {
      detail: `Updates can't be installed from Settings: ${error.availability}.`,
    });
  }
  return undefined;
}

/** A run as the API answers it. */
export function runAnswer(run: UpdateRun): UpdateRunAnswer {
  return {
    ...run,
    startedAt: run.startedAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
  };
}
