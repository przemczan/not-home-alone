import {
  locationRoutes,
  problemTypes,
  type LocationSharing as LocationSharingBody,
  type TemporaryShare as TemporaryShareBody,
} from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import type { RequestContext } from "../../../../platform/http/request-context.ts";
import { moduleRoute, type ModuleRoute } from "../../../../platform/modules/index.ts";
import type { Actor } from "../../application/actor.ts";
import type { ChangeLocationSharing } from "../../application/change-location-sharing.ts";
import type { GetLocationSharing } from "../../application/get-location-sharing.ts";
import type { MarkLocationNoticeShown } from "../../application/mark-location-notice-shown.ts";
import type { OwnSharing } from "../../application/own-sharing.ts";
import type { SetLocationControl } from "../../application/set-location-control.ts";
import type {
  CreateTemporaryShare,
  DeleteTemporaryShare,
} from "../../application/temporary-shares.ts";
import type { TemporaryShare } from "../../domain/who-sees-whom.ts";
import { answeringProblems } from "./problems.ts";

export interface LocationServices {
  readonly getLocationSharing: GetLocationSharing;
  readonly changeLocationSharing: ChangeLocationSharing;
  readonly createTemporaryShare: CreateTemporaryShare;
  readonly deleteTemporaryShare: DeleteTemporaryShare;
  readonly markLocationNoticeShown: MarkLocationNoticeShown;
  readonly setLocationControl: SetLocationControl;
}

/** The module's routes, each answered by its application service. */
export function locationRouteHandlers(services: LocationServices): ModuleRoute[] {
  return [
    moduleRoute(locationRoutes.getLocationSharing, async (_request, context) =>
      answeringProblems(() => ({
        status: 200,
        body: sharingBody(services.getLocationSharing.execute(actorOf(context))),
      })),
    ),
    moduleRoute(locationRoutes.changeLocationSharing, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: sharingBody(
          services.changeLocationSharing.execute(actorOf(context), {
            shareWith: body.shareWith,
            pausedUntil: dateOf(body.pausedUntil),
            stopped: body.stopped,
            checkInRecipients: body.checkInRecipients,
          }),
        ),
      })),
    ),
    moduleRoute(locationRoutes.createTemporaryShare, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 201,
        body: temporaryShareBody(
          services.createTemporaryShare.execute(actorOf(context), {
            memberIds: body.memberIds,
            until: dateOf(body.until),
          }),
        ),
      })),
    ),
    moduleRoute(locationRoutes.deleteTemporaryShare, async ({ params }, context) =>
      answeringProblems(() => {
        services.deleteTemporaryShare.execute(actorOf(context), params.shareId);
        return { status: 204 };
      }),
    ),
    moduleRoute(locationRoutes.markLocationNoticeShown, async (_request, context) =>
      answeringProblems(() => {
        services.markLocationNoticeShown.execute(actorOf(context));
        return { status: 204 };
      }),
    ),
    moduleRoute(locationRoutes.setLocationControl, async ({ params, body }, context) =>
      answeringProblems(async () => {
        await services.setLocationControl.execute(
          actorOf(context),
          params.childId,
          body.decidesOwnLocation,
        );
        return { status: 204 };
      }),
    ),
  ];
}

function actorOf(context: RequestContext): Actor {
  if (context.caller === null) throw new HttpProblem(401, problemTypes.signInRequired);
  const { familyId, memberId, role, sharedDevice } = context.caller;
  return { familyId, memberId, role, sharedDevice };
}

function dateOf(value: string | null): Date | null {
  return value === null ? null : new Date(value);
}

function sharingBody(sharing: OwnSharing): LocationSharingBody {
  return {
    shareWith: [...sharing.shareWith],
    pausedUntil: sharing.pausedUntil?.toISOString() ?? null,
    stopped: sharing.stopped,
    temporaryShares: sharing.temporaryShares.map(temporaryShareBody),
    checkInRecipients: [...sharing.checkInRecipients],
    ...(sharing.decidesOwnLocation === undefined
      ? {}
      : { decidesOwnLocation: sharing.decidesOwnLocation }),
    noticeShown: sharing.noticeShown,
  };
}

function temporaryShareBody(share: TemporaryShare): TemporaryShareBody {
  return {
    id: share.id,
    memberIds: [...share.viewerIds],
    from: share.from.toISOString(),
    until: share.until?.toISOString() ?? null,
  };
}
