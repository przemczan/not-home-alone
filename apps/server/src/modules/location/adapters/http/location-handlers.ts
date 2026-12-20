import {
  historyDayChoices,
  locationMapRoutes,
  locationRoutes,
  locationSettingsRoutes,
  problemTypes,
  type HistoryDays,
  type HistoryPosition,
  type LatestPosition,
  type LocationMember as LocationMemberBody,
  type LocationSettings as LocationSettingsBody,
  type MapDownload as MapDownloadBody,
  type MapFile as MapFileBody,
  type LocationSharing as LocationSharingBody,
  type PositionPlaceName,
  type TemporaryShare as TemporaryShareBody,
} from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import { auditOriginOf, type RequestContext } from "../../../../platform/http/request-context.ts";
import { moduleRoute, type ModuleRoute } from "../../../../platform/modules/index.ts";
import type { Actor } from "../../application/actor.ts";
import type { ChangeLocationSharing } from "../../application/change-location-sharing.ts";
import type { GetLocationSharing } from "../../application/get-location-sharing.ts";
import type {
  FamilyLocationSettings,
  LocationSettings,
  SettingsCaller,
} from "../../application/location-settings.ts";
import type { LocateMember } from "../../application/locate-now.ts";
import type { MapDownloadState } from "../../application/map-downloads.ts";
import type { MarkLocationNoticeShown } from "../../application/mark-location-notice-shown.ts";
import type { OwnSharing } from "../../application/own-sharing.ts";
import type {
  GetLocationControl,
  SetLocationControl,
} from "../../application/set-location-control.ts";
import type { SetPhoneState, UploadPositions } from "../../application/sharing-from-the-phone.ts";
import type { GetLocationMap, GetLocationTile } from "../../application/the-map-source.ts";
import type {
  DeleteLocationHistory,
  GetLocationHistory,
  ListLocationMembers,
  MemberOnMap,
  PositionName,
  SetLocationWatching,
} from "../../application/the-map.ts";
import type {
  CreateTemporaryShare,
  DeleteTemporaryShare,
} from "../../application/temporary-shares.ts";
import type { Position } from "../../domain/positions.ts";
import type { InstalledMapFile } from "../../ports/map-file.ts";
import type { TemporaryShare } from "../../domain/who-sees-whom.ts";
import { answeringProblems } from "./problems.ts";

export interface LocationServices {
  readonly getLocationSharing: GetLocationSharing;
  readonly changeLocationSharing: ChangeLocationSharing;
  readonly createTemporaryShare: CreateTemporaryShare;
  readonly deleteTemporaryShare: DeleteTemporaryShare;
  readonly markLocationNoticeShown: MarkLocationNoticeShown;
  readonly getLocationControl: GetLocationControl;
  readonly setLocationControl: SetLocationControl;
  readonly uploadLocationPositions: UploadPositions;
  readonly setLocationPhoneState: SetPhoneState;
  readonly listLocationMembers: ListLocationMembers;
  readonly getLocationHistory: GetLocationHistory;
  readonly setLocationWatching: SetLocationWatching;
  readonly locateLocationMember: LocateMember;
  readonly deleteLocationHistory: DeleteLocationHistory;
  readonly getLocationTile: GetLocationTile;
  readonly getLocationMap: GetLocationMap;
  readonly locationSettings: LocationSettings;
}

/**
 * A day of private caching for a tile: a new download changes the tiles only a few times a year,
 * and a tile a day old still fits the style, as both come from the same basemap; past that, the
 * new map file's tiles show. Private, as the route needs the session (docs/location/api.md#routes).
 */
const TILE_CACHE_CONTROL = "private, max-age=86400";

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
    moduleRoute(locationRoutes.getLocationControl, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: {
          decidesOwnLocation: services.getLocationControl.execute(actorOf(context), params.childId),
        },
      })),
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
      answeringProblems(async () => ({
        status: 200,
        body: {
          members: (await services.listLocationMembers.execute(actorOf(context))).map(
            memberOnMapBody,
          ),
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
    moduleRoute(locationRoutes.locateLocationMember, async ({ params }, context) =>
      answeringProblems(() => {
        services.locateLocationMember.execute(actorOf(context), params.memberId);
        return { status: 202 };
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
    moduleRoute(
      locationMapRoutes.getLocationTile,
      async ({ params }, context, { request, reply }) => {
        const tile = await answeringProblems(() =>
          services.getLocationTile.execute(actorOf(context), params),
        );
        // Kept as long as a tile, so panning past the area's edge doesn't ask for it again.
        void reply.header("cache-control", TILE_CACHE_CONTROL);
        if (tile === undefined) return { status: 204 };
        // The bytes as stored: gzip is the file's encoding, so no compression is added on top.
        void reply.code(200).headers({
          "content-type": "application/vnd.mapbox-vector-tile",
          ...(tile.compression === "gzip" ? { "content-encoding": "gzip" } : {}),
          "content-length": String(tile.bytes.byteLength),
        });
        return request.method === "HEAD" ? reply.send() : reply.send(Buffer.from(tile.bytes));
      },
    ),
    moduleRoute(locationMapRoutes.getLocationMap, async ({ query }, context) =>
      answeringProblems(async () => ({
        status: 200,
        body: await services.getLocationMap.execute(actorOf(context), query),
      })),
    ),
    ...settingsRouteHandlers(services.locationSettings),
  ];
}

/** The family's Location settings and the map download, an admin's. */
function settingsRouteHandlers(settings: LocationSettings): ModuleRoute[] {
  return [
    moduleRoute(locationSettingsRoutes.getLocationSettings, async (_request, context) =>
      answeringProblems(() => ({
        status: 200,
        body: settingsBody(settings.read(settingsCallerOf(context))),
      })),
    ),
    moduleRoute(locationSettingsRoutes.changeLocationSettings, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: settingsBody(settings.change(settingsCallerOf(context), body)),
      })),
    ),
    moduleRoute(locationSettingsRoutes.measureLocationMap, async ({ body }, context) =>
      answeringProblems(async () => ({
        status: 200,
        body: await settings.measure(settingsCallerOf(context), body.area),
      })),
    ),
    moduleRoute(locationSettingsRoutes.downloadLocationMap, async ({ body }, context) =>
      answeringProblems(async () => {
        await settings.download(settingsCallerOf(context), body.area);
        return { status: 202 };
      }),
    ),
  ];
}

function settingsCallerOf(context: RequestContext): SettingsCaller {
  if (context.caller === null) throw new HttpProblem(401, problemTypes.signInRequired);
  return { familyId: context.caller.familyId, isAdmin: context.caller.isAdmin };
}

function settingsBody(settings: FamilyLocationSettings): LocationSettingsBody {
  return {
    historyDays: historyDaysOf(settings.historyDays),
    mapFile: settings.mapFile === null ? null : mapFileBody(settings.mapFile),
    hostedMap: settings.hostedMap,
    download: settings.download === null ? null : downloadBody(settings.download),
  };
}

/** The file's record without what only the store reads, such as its file's name. */
function mapFileBody(file: InstalledMapFile): MapFileBody {
  const { area, buildDate, sourceUrl, bytes, downloadedAt } = file;
  return { area, buildDate, sourceUrl, bytes, downloadedAt };
}

/** The column holds only the contract's choices, as only this route writes it. */
function historyDaysOf(days: number): HistoryDays {
  const choice = historyDayChoices.find((each) => each === days);
  if (choice === undefined) throw new Error(`location_settings holds ${String(days)} history days`);
  return choice;
}

function downloadBody(download: MapDownloadState): MapDownloadBody {
  return download.state === "running"
    ? { ...download, startedAt: download.startedAt.toISOString() }
    : { ...download, failedAt: download.failedAt.toISOString() };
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
    historyDays: historyDaysOf(sharing.historyDays),
    membersWithAccess: [...sharing.membersWithAccess],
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
      : { latest: latestPositionBody(member.latest.position, member.latest.name) }),
  };
}

function latestPositionBody(position: Position, name: PositionName | undefined): LatestPosition {
  return {
    latitude: position.latitude,
    longitude: position.longitude,
    accuracyM: position.accuracyM,
    recordedAt: position.recordedAt.toISOString(),
    batteryPercent: position.batteryPercent,
    placeName: placeNameBody(name),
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

function placeNameBody(name: PositionName | undefined): PositionPlaceName | null {
  if (name === undefined) return null;
  if (name.kind === "place")
    return { kind: "place", placeId: name.place.id, name: name.place.name };
  return { kind: "near", road: name.road, area: name.area };
}
