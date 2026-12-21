import {
  problemTypes,
  updatesRoutes,
  type InstallMethod,
  type UpdatesOverview,
} from "@nothomealone/contracts";
import type { Clock } from "../clock.ts";
import { HttpProblem } from "../http/problems.ts";
import { auditOriginOf } from "../http/request-context.ts";
import type { GitCheck } from "./git-check.ts";
import { RateLimiter, type RateLimitRule } from "../http/rate-limit.ts";
import { handle, type RouteHandlers } from "../http/routes.ts";
import type { ReleaseCheck } from "./release-check.ts";
import type { UpdateService } from "./update-service.ts";
import { refusalOf, runAnswer } from "./updates-routes.ts";

/**
 * How often Check now asks GitHub, or in git mode starts the git check, for the whole instance (docs/installation/decisions/0020-release-check.md):
 * once a minute and 10 times an hour, well within GitHub's 60 unauthenticated requests an hour.
 */
export const CHECK_NOW_LIMITS: readonly RateLimitRule[] = [
  { limit: 1, windowMs: 60_000 },
  { limit: 10, windowMs: 3_600_000 },
];

/** Check now is limited for the instance, whoever presses it. */
const CHECK_NOW_KEY = "instance";

export interface UpdatesOverviewDependencies {
  readonly updates: UpdateService;
  readonly releaseCheck: Pick<
    ReleaseCheck,
    "enabled" | "check" | "overview" | "includeBetas" | "setIncludeBetas"
  >;
  /** In git mode, the check of the branch, which Check now starts instead of asking GitHub. */
  readonly gitCheck: Pick<GitCheck, "enabled" | "check" | "overview"> | null;
  readonly installMethod: InstallMethod;
  readonly clock: Clock;
}

/**
 * The handlers of Settings › Updates' overview (docs/installation/decisions/0014-updates-screen.md):
 * the release running, the latest release the check kept, the check's state and the last run, and
 * Check now, which answers the overview after the check, even a failed one, as the check keeps it;
 * and the settings, whose change checks again when Check now's limit allows. In git mode the
 * overview answers the branch's latest commit, Check now starts the git check, and the branch
 * switch answers the overview of the branch switched to.
 */
export function createUpdatesOverviewHandlers(
  dependencies: UpdatesOverviewDependencies,
): RouteHandlers {
  const { updates, releaseCheck, gitCheck, installMethod } = dependencies;
  const checkNowLimiter = new RateLimiter(CHECK_NOW_LIMITS, dependencies.clock);
  const activeCheck = gitCheck ?? releaseCheck;

  const overview = async (): Promise<UpdatesOverview> => {
    const { version, architecture, commit, branch } = updates.runningRelease();
    const [availability, run] = await Promise.all([updates.availability(), updates.status()]);
    const common = {
      installMethod,
      running: { version, architecture, commit, branch },
      availability,
      run: run === null ? null : runAnswer(run),
    };
    const release = releaseCheck.overview({ version });
    if (gitCheck === null) return { ...common, ...release, source: "release", git: null };
    // A test instance is offered its branch's latest commit, never a release.
    return {
      ...common,
      ...(await gitCheck.overview({ commit, branch })),
      repository: release.repository,
      source: "git",
      latest: null,
      older: false,
      sameTrack: false,
    };
  };

  return {
    ...handle(updatesRoutes.getUpdates, async () => ({ status: 200, body: await overview() })),
    ...handle(updatesRoutes.checkForUpdates, async () => {
      if (!activeCheck.enabled) {
        throw new HttpProblem(409, problemTypes.releaseCheckOff, {
          detail: "The release check is off on this server (UPDATE_CHECK=false).",
        });
      }
      checkNowLimiter.assertAllowed(
        CHECK_NOW_KEY,
        "Check now runs once a minute and 10 times an hour. Try again later.",
      );
      checkNowLimiter.record(CHECK_NOW_KEY);
      await activeCheck.check();
      return { status: 200, body: await overview() };
    }),
    ...handle(updatesRoutes.switchUpdateBranch, async ({ body }, context) => {
      if (context.caller === null) throw new Error("An admin route ran without a caller");
      try {
        await updates.switchBranch({
          branch: body.branch,
          memberId: context.caller.memberId,
          origin: auditOriginOf(context),
        });
      } catch (error) {
        throw refusalOf(error) ?? error;
      }
      return { status: 200, body: await overview() };
    }),
    ...handle(updatesRoutes.getUpdateSettings, () => ({
      status: 200,
      body: { includeBetas: releaseCheck.includeBetas() },
    })),
    ...handle(updatesRoutes.changeUpdateSettings, async ({ body }) => {
      releaseCheck.setIncludeBetas(body.includeBetas);
      // Past Check now's limit the change still holds; the timer's next check follows it.
      if (releaseCheck.enabled && checkNowLimiter.retryAfterMs(CHECK_NOW_KEY) === 0) {
        checkNowLimiter.record(CHECK_NOW_KEY);
        await releaseCheck.check();
      }
      return { status: 200, body: { includeBetas: releaseCheck.includeBetas() } };
    }),
  };
}
