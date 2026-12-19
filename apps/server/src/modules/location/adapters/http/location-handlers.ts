import {
  locationRoutes,
  problemTypes,
  type HistoryPosition,
  type LatestPosition,
  type LocationMember as LocationMemberBody,
  type LocationSharing as LocationSharingBody,
  type TemporaryShare as TemporaryShareBody,
} from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import { auditOriginOf, type RequestContext } from "../../../../platform/http/request-context.ts";
import { moduleRoute, type ModuleRoute } from "../../../../platform/modules/index.ts";
import type { Actor } from "../../application/actor.ts";
import type { ChangeLocationSharing } from "../../application/change-location-sharing.ts";
import type { GetLocationSharing } from "../../application/get-location-sharing.ts";
import type { MarkLocationNoticeShown } from "../../application/mark-location-notice-shown.ts";
import type { OwnSharing } from "../../application/own-sharing.ts";
import type { SetLocationControl } from "../../application/set-location-control.ts";
import type { SetPhoneState, UploadPositions } from "../../application/sharing-from-the-phone.ts";
import type {
  DeleteLocationHistory,
  GetLocationHistory,
  ListLocationMembers,
  MemberOnMap,
  SetLocationWatching,
} from "../../application/the-map.ts";
import type {
  CreateTemporaryShare,
  DeleteTemporaryShare,
} from "../../application/temporary-shares.ts";
import type { Position } from "../../domain/positions.ts";
import type { TemporaryShare } from "../../domain/who-sees-whom.ts";
import { answeringProblems } from "./problems.ts";

export interface LocationServices {
  readonly getLocationSharing: GetLocationSharing;
  readonly changeLocationSharing: ChangeLocationSharing;
  readonly createTemporaryShare: CreateTemporaryShare;
  readonly deleteTemporaryShare: DeleteTemporaryShare;
  readonly markLocationNoticeShown: MarkLocationNoticeShown;
  readonly setLocationControl: SetLocationControl;
  readonly uploadLocationPositions: UploadPositions;
  readonly setLocationPhoneState: SetPhoneState;
  readonly listLocationMembers: ListLocationMembers;
  readonly getLocationHistory: GetLocationHistory;
  readonly setLocationWatching: SetLocationWatching;
  readonly deleteLocationHistory: DeleteLocationHistory;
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
    moduleRoute(locationRoutes.uploadLocationPositions, async ({ body }, context) =>
      answeringProblems(() => {
        const result = services.uploadLocationPositions.execute(
          actorOf(context),
          body.positions.map((position) => ({
            ...position,
            recordedAt: new Date(position.recordedAt),
          })),
        );
        return {
          status: 200,
          body: { refused: [...result.refused], watched: result.watched, sharing: result.sharing },
        };
      }),
    ),
    moduleRoute(locationRoutes.setLocationPhoneState, async ({ body }, context) =>
      answeringProblems(async () => {
        await services.setLocationPhoneState.execute(actorOf(context), body.state);
        return { status: 204 };
      }),
    ),
    moduleRoute(locationRoutes.listLocationMembers, async (_request, context) =>
      answeringProblems(() => ({
        status: 200,
        body: {
          members: services.listLocationMembers.execute(actorOf(context)).map(memberOnMapBody),
        },
      })),
    ),
    moduleRoute(locationRoutes.getLocationHistory, async ({ params, query }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: {
          positions: services.getLocationHistory
            .execute(actorOf(context), params.memberId, new Date(query.from), new Date(query.to))
            .map(historyPositionBody),
        },
      })),
    ),
    moduleRoute(locationRoutes.setLocationWatching, async ({ body }, context) =>
      answeringProblems(() => {
        services.setLocationWatching.execute(
          actorOf(context),
          sessionIdOf(context),
          body.memberIds,
        );
        return { status: 204 };
      }),
    ),
    moduleRoute(locationRoutes.deleteLocationHistory, async ({ params }, context) =>
      answeringProblems(() => {
        services.deleteLocationHistory.execute(
          actorOf(context),
          params.memberId,
          auditOriginOf(context),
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

/** The caller's session, which an open map's watching is kept by. */
function sessionIdOf(context: RequestContext): string {
  if (context.caller === null) throw new HttpProblem(401, problemTypes.signInRequired);
  return context.caller.sessionId;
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

function memberOnMapBody(member: MemberOnMap): LocationMemberBody {
  return {
    memberId: member.memberId,
    state: member.state,
    ...(member.pausedUntil === undefined ? {} : { pausedUntil: member.pausedUntil.toISOString() }),
    ...(member.latest === undefined
      ? {}
      : { latest: latestPositionBody(member.latest.position, member.latest.place) }),
  };
}

function latestPositionBody(
  position: Position,
  place: { readonly id: string; readonly name: string } | undefined,
): LatestPosition {
  return {
    latitude: position.latitude,
    longitude: position.longitude,
    accuracyM: position.accuracyM,
    recordedAt: position.recordedAt.toISOString(),
    batteryPercent: position.batteryPercent,
    placeName: place === undefined ? null : { kind: "place", placeId: place.id, name: place.name },
  };
}

function historyPositionBody(position: Position): HistoryPosition {
  return {
    recordedAt: position.recordedAt.toISOString(),
    latitude: position.latitude,
    longitude: position.longitude,
    accuracyM: position.accuracyM,
  };
}
