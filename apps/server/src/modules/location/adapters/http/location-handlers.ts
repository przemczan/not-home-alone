import {
  historyDayChoices,
  locationCheckInRoutes,
  locationConnectionRoutes,
  locationMapRoutes,
  locationPlaceRoutes,
  locationRoutes,
  locationSearchRoutes,
  locationSettingsRoutes,
  PLACE_ICON_DEFAULT,
  PLACE_RADIUS_DEFAULT_M,
  problemTypes,
  type ConnectionsChoice as ConnectionsChoiceBody,
  type HistoryDays,
  type HistoryPosition,
  type LatestPosition,
  type LocationMember as LocationMemberBody,
  type LocationSettings as LocationSettingsBody,
  type MapDownload as MapDownloadBody,
  type MapFile as MapFileBody,
  type Place as PlaceBody,
  type PlaceAlert as PlaceAlertBody,
  type LocationSharing as LocationSharingBody,
  type PositionPlaceName,
  type SendingPurpose,
  type TemporaryShare as TemporaryShareBody,
} from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import { auditOriginOf, type RequestContext } from "../../../../platform/http/request-context.ts";
import { moduleRoute, type ModuleRoute } from "../../../../platform/modules/index.ts";
import type { Actor } from "../../application/actor.ts";
import type { SearchAddresses } from "../../application/address-search.ts";
import type { ChangeLocationSharing } from "../../application/change-location-sharing.ts";
import type {
  ConnectionsChoice,
  ConnectionsChoices,
} from "../../application/connections-choice.ts";
import type { GetLocationSharing } from "../../application/get-location-sharing.ts";
import type {
  FamilyLocationSettings,
  LocationSettings,
  SettingsCaller,
} from "../../application/location-settings.ts";
import type { LocationSwitch } from "../../application/location-switch.ts";
import type { LocateMember } from "../../application/locate-now.ts";
import type { MapDownloadState } from "../../application/map-downloads.ts";
import type { MarkLocationNoticeShown } from "../../application/mark-location-notice-shown.ts";
import type { OwnSharing } from "../../application/own-sharing.ts";
import type { CheckInSender, SendCheckIn } from "../../application/send-check-in.ts";
import type {
  AddPlace,
  ChangePlace,
  DeletePlace,
  GetPlaceAlerts,
  ListPlaces,
  SetPlaceAlerts,
  TickPlaceForConnections,
} from "../../application/places.ts";
import type {
  GetLocationControl,
  SetLocationControl,
} from "../../application/set-location-control.ts";
import type { SendingFor, SendingPhone } from "../../application/sending-phone.ts";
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
import type { PlaceAlert, PlaceDeleter, StoredPlace } from "../../domain/places.ts";
import type { Position } from "../../domain/positions.ts";
import type { InstalledMapFile } from "../../ports/map-file.ts";
import type { TemporaryShare } from "../../domain/who-sees-whom.ts";
import { actorOf, sessionIdOf } from "./callers.ts";
import { answeringProblems } from "./problems.ts";
import { reminderRouteHandlers, type ReminderServices } from "./reminder-handlers.ts";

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
  readonly locationSwitch: LocationSwitch;
  readonly places: PlaceServices;
  readonly reminders: ReminderServices;
  readonly searchLocationAddresses: SearchAddresses;
  readonly sendLocationCheckIn: SendCheckIn;
  readonly connectionsChoices: ConnectionsChoices;
  readonly sendingPhone: SendingPhone;
}

/** The services of the places and alerts routes (docs/location/places.md). */
export interface PlaceServices {
  readonly listLocationPlaces: ListPlaces;
  readonly addLocationPlace: AddPlace;
  readonly changeLocationPlace: ChangePlace;
  readonly deleteLocationPlace: DeletePlace;
  readonly tickPlaceForConnections: TickPlaceForConnections;
  readonly getLocationPlaceAlerts: GetPlaceAlerts;
  readonly setLocationPlaceAlerts: SetPlaceAlerts;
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
    moduleRoute(locationRoutes.changeLocationSwitch, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: sharingBody(
          services.locationSwitch.change(
            actorOf(context),
            body.to === "paused" ? { to: body.to, until: new Date(body.until) } : body,
          ),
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
      answeringProblems(async () => {
        const result = await services.uploadLocationPositions.execute(
          actorOf(context),
          sessionIdOf(context),
          body.positions.map((position) => ({
            ...position,
            moving: position.moving ?? null,
            silentAtRest: position.silentAtRest ?? null,
            recordedAt: new Date(position.recordedAt),
          })),
        );
        return {
          status: 200,
          body: {
            refused: [...result.refused],
            watched: result.watched,
            sharing: result.sharing,
            location: result.location,
            sendForOwnReminders: result.sendFor.ownReminders,
            sendFor: sendForBody(result.sendFor),
          },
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
    moduleRoute(locationSearchRoutes.searchLocationAddresses, async ({ query }, context) =>
      answeringProblems(async () => {
        const found = await services.searchLocationAddresses.execute(actorOf(context), query);
        return { status: 200, body: { source: found.source, results: [...found.results] } };
      }),
    ),
    moduleRoute(locationCheckInRoutes.sendLocationCheckIn, async ({ body }, context) =>
      answeringProblems(async () => {
        await services.sendLocationCheckIn.execute(checkInSenderOf(context), {
          ...body,
          position: { ...body.position, recordedAt: new Date(body.position.recordedAt) },
        });
        return { status: 201 };
      }),
    ),
    ...settingsRouteHandlers(services.locationSettings),
    ...placeRouteHandlers(services.places),
    ...connectionsChoiceRouteHandlers(services.connectionsChoices),
    ...sendingPhoneRouteHandlers(services.sendingPhone),
    ...reminderRouteHandlers(services.reminders),
  ];
}

/** Whether connections may know which ticked places each member is at (docs/integrations/api.md). */
function connectionsChoiceRouteHandlers(choices: ConnectionsChoices): ModuleRoute[] {
  return [
    moduleRoute(locationConnectionRoutes.getOwnConnectionsChoice, async (_request, context) =>
      answeringProblems(() => ({
        status: 200,
        body: connectionsChoiceBody(choices.own(actorOf(context))),
      })),
    ),
    moduleRoute(locationConnectionRoutes.setOwnConnectionsChoice, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: connectionsChoiceBody(choices.setOwn(actorOf(context), body.mayKnow)),
      })),
    ),
    moduleRoute(locationConnectionRoutes.getConnectionsChoiceOf, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: connectionsChoiceBody(choices.ofChild(actorOf(context), params.memberId)),
      })),
    ),
    moduleRoute(
      locationConnectionRoutes.setConnectionsChoiceOf,
      async ({ params, body }, context) =>
        answeringProblems(async () => ({
          status: 200,
          body: connectionsChoiceBody(
            await choices.setOfChild(actorOf(context), params.memberId, body.mayKnow),
          ),
        })),
    ),
  ];
}

function connectionsChoiceBody(choice: ConnectionsChoice): ConnectionsChoiceBody {
  const { mayKnow, withoutSharing, decidedBy, connections, places, told, unknownBecause } = choice;
  return {
    mayKnow,
    withoutSharing,
    whileNobodySees: withoutSharing,
    decidedBy,
    connections: connections.map(({ id, name }) => ({ id, name })),
    places: places.map(({ id, name, icon }) => ({ id, name, icon })),
    told: told === null ? null : [...told],
    unknownBecause,
  };
}

/** What the member's phone sends for beside sharing. */
function sendingPhoneRouteHandlers(sendingPhone: SendingPhone): ModuleRoute[] {
  return [
    moduleRoute(locationConnectionRoutes.setSendingPhone, async ({ body }, context) =>
      answeringProblems(() => {
        const can = new Set(body.canSendFor);
        const sendFor = sendingPhone.report(actorOf(context), sessionIdOf(context), {
          ownReminders: can.has("own-reminders" satisfies SendingPurpose),
          connections: can.has("connections" satisfies SendingPurpose),
        });
        return { status: 200, body: { sendFor: sendForBody(sendFor) } };
      }),
    ),
  ];
}

function sendForBody({ ownReminders, connections }: SendingFor): SendingPurpose[] {
  return [
    ...(ownReminders ? (["own-reminders"] as const) : []),
    ...(connections ? (["connections"] as const) : []),
  ];
}

/** The caller as a check-in's sender: whether they are an admin counts for the chat it posts to. */
function checkInSenderOf(context: RequestContext): CheckInSender {
  if (context.caller === null) throw new HttpProblem(401, problemTypes.signInRequired);
  return { ...actorOf(context), isAdmin: context.caller.isAdmin };
}

/** The family's places and each member's own alerts. */
function placeRouteHandlers(places: PlaceServices): ModuleRoute[] {
  return [
    moduleRoute(locationPlaceRoutes.listLocationPlaces, async (_request, context) =>
      answeringProblems(() => ({
        status: 200,
        body: { places: places.listLocationPlaces.execute(actorOf(context)).map(placeBody) },
      })),
    ),
    moduleRoute(locationPlaceRoutes.addLocationPlace, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 201,
        body: placeBody(
          places.addLocationPlace.execute(actorOf(context), {
            ...body,
            radiusM: body.radiusM ?? PLACE_RADIUS_DEFAULT_M,
            icon: body.icon ?? PLACE_ICON_DEFAULT,
          }),
        ),
      })),
    ),
    moduleRoute(locationPlaceRoutes.changeLocationPlace, async ({ params, body }, context) =>
      answeringProblems(async () => ({
        status: 200,
        body: placeBody(
          await places.changeLocationPlace.execute(actorOf(context), params.placeId, body),
        ),
      })),
    ),
    moduleRoute(locationPlaceRoutes.deleteLocationPlace, async ({ params }, context) =>
      answeringProblems(async () => {
        await places.deleteLocationPlace.execute(placeDeleterOf(context), params.placeId);
        return { status: 204 };
      }),
    ),
    moduleRoute(locationConnectionRoutes.tickPlaceForConnections, async ({ params }, context) =>
      answeringProblems(async () => ({
        status: 200,
        body: placeBody(
          await places.tickPlaceForConnections.execute(actorOf(context), params.placeId, true),
        ),
      })),
    ),
    moduleRoute(locationConnectionRoutes.untickPlaceForConnections, async ({ params }, context) =>
      answeringProblems(async () => ({
        status: 200,
        body: placeBody(
          await places.tickPlaceForConnections.execute(actorOf(context), params.placeId, false),
        ),
      })),
    ),
    moduleRoute(locationPlaceRoutes.getLocationPlaceAlerts, async (_request, context) =>
      answeringProblems(() => ({
        status: 200,
        body: { alerts: places.getLocationPlaceAlerts.execute(actorOf(context)).map(alertBody) },
      })),
    ),
    moduleRoute(locationPlaceRoutes.setLocationPlaceAlerts, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: {
          alerts: places.setLocationPlaceAlerts
            .execute(actorOf(context), body.alerts)
            .map(alertBody),
        },
      })),
    ),
  ];
}

/** The caller as a place's deletion reads them: an admin may delete any place. */
function placeDeleterOf(context: RequestContext): Actor & PlaceDeleter {
  if (context.caller === null) throw new HttpProblem(401, problemTypes.signInRequired);
  return { ...actorOf(context), isAdmin: context.caller.isAdmin };
}

function placeBody(place: StoredPlace): PlaceBody {
  const { id, name, latitude, longitude, radiusM, icon, createdBy, connectionsMayKnow } = place;
  return { id, name, latitude, longitude, radiusM, icon, createdBy, connectionsMayKnow };
}

function alertBody(alert: PlaceAlert): PlaceAlertBody {
  const { placeId, memberId, onArrive, onLeave } = alert;
  return { placeId, memberId, onArrive, onLeave };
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

function dateOf(value: string | null): Date | null {
  return value === null ? null : new Date(value);
}

function sharingBody(sharing: OwnSharing): LocationSharingBody {
  return {
    location: sharing.location,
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
    isYou: member.isYou,
    state: member.state,
    ...(member.pausedUntil === undefined ? {} : { pausedUntil: member.pausedUntil.toISOString() }),
    ...(member.location === undefined ? {} : { location: member.location }),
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
    ...(position.moving === null ? {} : { moving: position.moving }),
    ...(position.silentAtRest === null ? {} : { silentAtRest: position.silentAtRest }),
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
