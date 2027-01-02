import {
  LOCATION_MODULE_KEY,
  locationEvents,
  locationRoutes,
  type PlacesForConnections as PlacesForConnectionsBody,
} from "@nothomealone/contracts";
import {
  noFilesToRemove,
  type ModuleDefinition,
  type ModuleMember,
  type ModuleNotificationType,
  type ModulePlatform,
} from "../../platform/modules/index.ts";
import { RateLimiter } from "../../platform/http/rate-limit.ts";
import { PlatformLocationAudit } from "./adapters/audit/platform-location-audit.ts";
import { locationRouteHandlers } from "./adapters/http/location-handlers.ts";
import { PlatformLinkedItems } from "./adapters/links/platform-linked-items.ts";
import { LiveLocationChanges } from "./adapters/live-updates/live-location-changes.ts";
import { MapTilerAddressSearch } from "./adapters/geocoding/maptiler-address-search.ts";
import { StadiaAddressSearch } from "./adapters/geocoding/stadia-address-search.ts";
import { MapFileAddressIndex } from "./adapters/maps/map-file-address-search.ts";
import { PmtilesMapTiles } from "./adapters/maps/pmtiles-map-tiles.ts";
import { mapUserAgent } from "./adapters/pmtiles/http-range-source.ts";
import { ProtomapsStyles } from "./adapters/maps/protomaps-style.ts";
import { TileNearNames } from "./adapters/maps/tile-near-names.ts";
import { PlatformCheckInChat } from "./adapters/family-posts/platform-check-in-chat.ts";
import { PlatformLocatePush } from "./adapters/notifications/platform-locate-push.ts";
import {
  ARRIVED,
  CHECK_IN,
  CHILD_LOCATION_OFF,
  CONNECTIONS_NEWS,
  CONTROL_HANDED_OVER,
  CONTROL_TAKEN_BACK,
  LEFT,
  PlatformLocationNotifications,
  REMINDER,
  PlatformLocationOffReminders,
  YOUR_LOCATION,
} from "./adapters/notifications/platform-location-notifications.ts";
import {
  deleteLocationData,
  deleteRemovedMembersLocation,
} from "./adapters/sqlite/location-data.ts";
import { SqliteConnectionsChoiceRepository } from "./adapters/sqlite/sqlite-connections-choice-repository.ts";
import { SqliteHomeOrAwayEndingRepository } from "./adapters/sqlite/sqlite-home-or-away-ending-repository.ts";
import {
  SqliteFamilies,
  SqliteLocationSettingsRepository,
  SqlitePhoneStateRepository,
} from "./adapters/sqlite/sqlite-location-family-repositories.ts";
import {
  SqlitePlaceAlertRepository,
  SqlitePlacePresenceRepository,
  SqlitePlaceRepository,
} from "./adapters/sqlite/sqlite-place-repositories.ts";
import { SqlitePositionRepository } from "./adapters/sqlite/sqlite-position-repository.ts";
import {
  connectionTrackTables,
  ownTrackTables,
  SqlitePrivateTrackRepository,
} from "./adapters/sqlite/sqlite-private-track-repository.ts";
import {
  SqliteOwnReminderConsentRepository,
  SqliteReminderPhoneRepository,
  SqliteReminderRepository,
} from "./adapters/sqlite/sqlite-reminder-repositories.ts";
import { SqliteSharingPeriodRepository } from "./adapters/sqlite/sqlite-sharing-period-repository.ts";
import { SqliteSharingSettingsRepository } from "./adapters/sqlite/sqlite-sharing-settings-repository.ts";
import { SqliteSwitchUpgradeRepository } from "./adapters/sqlite/sqlite-switch-upgrade-repository.ts";
import { SqliteTemporaryShareRepository } from "./adapters/sqlite/sqlite-temporary-share-repository.ts";
import { SearchAddresses } from "./application/address-search.ts";
import { ChangeLocationSharing } from "./application/change-location-sharing.ts";
import { ConnectionSending } from "./application/connection-sending.ts";
import { ConnectionTrack } from "./application/connection-track.ts";
import { ConnectionsChoices } from "./application/connections-choice.ts";
import { ConnectionsConsents } from "./application/connections-consents.ts";
import { FamilySharing } from "./application/family-sharing.ts";
import { FollowForConnections } from "./application/follow-for-connections.ts";
import { FollowReminders } from "./application/follow-reminders.ts";
import { GetLocationSharing } from "./application/get-location-sharing.ts";
import { LOCATE_ASKS_PER_MEMBER, LocateMember } from "./application/locate-now.ts";
import { LocationOffWatch } from "./application/location-off.ts";
import { MarkLocationNoticeShown } from "./application/mark-location-notice-shown.ts";
import { OwnLocationForReminders } from "./application/own-location-for-reminders.ts";
import { OwnReminderSending } from "./application/own-reminder-sending.ts";
import { OwnTrack } from "./application/own-track.ts";
import { PlacePresence } from "./application/place-presence.ts";
import {
  AddPlace,
  ChangePlace,
  DeletePlace,
  GetPlaceAlerts,
  ListPlaces,
  SetPlaceAlerts,
  TickPlaceForConnections,
} from "./application/places.ts";
import { PlacesForConnections } from "./application/places-for-connections.ts";
import { PlacesLinkTarget, PlacesSearch } from "./application/places-links.ts";
import { PurgeReminders } from "./application/purge-reminders.ts";
import { ReminderViews } from "./application/reminder-views.ts";
import { OwnReminders } from "./application/reminders.ts";
import { GetLocationControl, SetLocationControl } from "./application/set-location-control.ts";
import { SendCheckIn } from "./application/send-check-in.ts";
import { SendingPhone } from "./application/sending-phone.ts";
import { SetPhoneState, UploadPositions } from "./application/sharing-from-the-phone.ts";
import { LocationSettling } from "./application/location-settling.ts";
import { LocationSwitch } from "./application/location-switch.ts";
import { LocationSettings } from "./application/location-settings.ts";
import { GetLocationMap, GetLocationTile } from "./application/the-map-source.ts";
import { CreateTemporaryShare, DeleteTemporaryShare } from "./application/temporary-shares.ts";
import {
  DeleteLocationHistory,
  GetLocationHistory,
  ListLocationMembers,
  PurgeHistory,
  SetLocationWatching,
} from "./application/the-map.ts";
import { TellHomeOrAwayEnded } from "./application/tell-home-or-away-ended.ts";
import { UpgradeToLocationSwitch } from "./application/upgrade-to-location-switch.ts";
import { Watching } from "./application/watching.ts";
import {
  internetMapSources,
  sweepMapsFolder,
  wireMapFile,
  type MapSources,
} from "./map-file-wiring.ts";
import type { Members, NamedLocationMember } from "./ports/members.ts";

/**
 * The composition root of location: the family map's sharing, who sees whom, and a Child's
 * "Decides about their own location", positions, history, the members on the map, the map file's
 * tiles and style, and the family's places with each member's arrive and leave alerts
 * (docs/location/spec.md, docs/location/maps.md, docs/location/places.md).
 */
export function createLocationModule(
  platform: ModulePlatform,
  mapSources: MapSources = internetMapSources(platform),
): ModuleDefinition {
  const members: Members = {
    find: (memberId) => {
      const member = platform.members.find(memberId);
      return member === undefined ? undefined : withPermission(member);
    },
    list: () => platform.members.list().map(withPermission),
  };
  // A permission is set per member or taken from the role; being an admin plays no part in it.
  function withPermission(member: ModuleMember): NamedLocationMember {
    return {
      memberId: member.memberId,
      displayName: member.displayName,
      role: member.role,
      permission: platform.members.permissionFor(
        { ...member, isAdmin: false },
        LOCATION_MODULE_KEY,
      ),
    };
  }
  const settings = new SqliteSharingSettingsRepository(platform.database.db);
  const temporaryShares = new SqliteTemporaryShareRepository(platform.database.db);
  const periods = new SqliteSharingPeriodRepository(platform.database.db);
  const transactions = platform.transactions;
  const changes = new LiveLocationChanges(platform.liveEvents);
  const sharing = new FamilySharing({ members, settings, temporaryShares, periods });
  const familySettings = new SqliteLocationSettingsRepository(platform.database.db);
  const notifications = new PlatformLocationNotifications(platform.notifications);
  const positions = new SqlitePositionRepository(platform.database.db);
  const phoneStates = new SqlitePhoneStateRepository(platform.database.db);
  const families = new SqliteFamilies(platform.database.db);
  const watching = new Watching();
  const places = new SqlitePlaceRepository(platform.database.db);
  const placeAlerts = new SqlitePlaceAlertRepository(platform.database.db);
  const presences = new SqlitePlacePresenceRepository(platform.database.db);
  const presence = new PlacePresence({
    places,
    alerts: placeAlerts,
    presence: presences,
    positions,
  });
  const connectionsChoiceRows = new SqliteConnectionsChoiceRepository(platform.database.db);
  const reminders = new SqliteReminderRepository(platform.database.db);
  const reminderPhones = new SqliteReminderPhoneRepository(platform.database.db);
  const ownTrack = new OwnTrack({
    track: new SqlitePrivateTrackRepository(platform.database.db, ownTrackTables),
    places,
  });
  const connectionTrack = new ConnectionTrack({
    track: new SqlitePrivateTrackRepository(platform.database.db, connectionTrackTables),
    places,
  });
  const connectionSending = new ConnectionSending({
    choices: connectionsChoiceRows,
    places,
    connections: platform.connections,
  });
  const followForConnections = new FollowForConnections({
    choices: connectionsChoiceRows,
    track: connectionTrack,
  });
  const placesForConnections = new PlacesForConnections({
    sharing,
    choices: connectionsChoiceRows,
    track: connectionTrack,
    phoneStates,
    phones: reminderPhones,
    appSessions: platform.appSessions,
    places,
    isOn: () => platform.modules.isOn(LOCATION_MODULE_KEY),
    clock: platform.clock,
  });
  const connectionsConsents = new ConnectionsConsents({
    sharing,
    choices: connectionsChoiceRows,
    track: connectionTrack,
    positions,
    presence: presences,
  });
  const placeServices = {
    members,
    places,
    alerts: placeAlerts,
    choices: connectionsChoiceRows,
    presence,
    ownTrack,
    connectionTrack,
    reminders,
    transactions,
    changes,
    notifications,
    clock: platform.clock,
  };
  const locationOff = new LocationOffWatch({
    members,
    sharing,
    positions,
    phoneStates,
    families,
    reminders: new PlatformLocationOffReminders(platform),
    clock: platform.clock,
  });
  const ownReminderSending = new OwnReminderSending({ reminders });
  const settling = new LocationSettling({
    families,
    sharing,
    settings,
    choices: connectionsChoiceRows,
    connections: platform.connections,
    reminders,
    positions,
    presence: presences,
    ownTrack,
    connectionTrack,
    ownReminderSending,
    connectionSending,
    followForConnections,
    locationOff,
    notifications,
    transactions,
    isOn: () => platform.modules.isOn(LOCATION_MODULE_KEY),
    deliveryFailed: (error) => {
      platform.logger.error({ err: error }, "A question about integrations couldn't be sent");
    },
    clock: platform.clock,
  });
  const changing = {
    members,
    settings,
    temporaryShares,
    sharing,
    transactions,
    settling,
    changes,
    clock: platform.clock,
  };
  const fromThePhone = {
    members,
    sharing,
    periods,
    positions,
    phoneStates,
    settings: familySettings,
    locationOff,
    watching,
    transactions,
    changes,
    notifications,
    presence,
    ownTrack,
    followReminders: new FollowReminders({ reminders, places }),
    ownReminderSending,
    connectionSending,
    followForConnections,
    reminderPhones,
    reminders,
    settling,
    clock: platform.clock,
  };
  const sendingPhone = new SendingPhone({
    members,
    sharing,
    phones: reminderPhones,
    ownReminderSending,
    connectionSending,
    followForConnections,
    transactions,
    changes,
    clock: platform.clock,
  });
  const tellHomeOrAwayEnded = new TellHomeOrAwayEnded({
    families,
    endings: new SqliteHomeOrAwayEndingRepository(platform.database.db),
    tellAdmins: () => platform.adminAlerts.homeOrAwayEnded(),
  });
  const switchUpgrade = new UpgradeToLocationSwitch({
    families,
    upgrades: new SqliteSwitchUpgradeRepository(platform.database.db),
    sharing,
    settings,
    ownReminderConsents: new SqliteOwnReminderConsentRepository(platform.database.db),
    reminders,
    choices: connectionsChoiceRows,
    places,
    connections: platform.connections,
    notifications,
    transactions,
    isOn: () => platform.modules.isOn(LOCATION_MODULE_KEY),
    clock: platform.clock,
  });
  let telling: Promise<unknown> = Promise.resolve();
  let hasStarted = false;
  const locationSwitch = new LocationSwitch({
    ...changing,
    consents: connectionsConsents,
    familySettings,
  });
  const linkedItems = new PlatformLinkedItems(platform.links);
  const reminderServices = {
    linkedItems,
    sendingPhone,
    ownReminders: new OwnReminders({
      members,
      sharing,
      places,
      reminders,
      linkedItems,
      views: new ReminderViews({
        members,
        sharing,
        places,
        positions,
        phoneStates,
        phones: reminderPhones,
        ownTrack,
        appSessions: platform.appSessions,
      }),
      transactions,
      settling,
      changes,
      notifications,
      clock: platform.clock,
    }),
    ownLocation: new OwnLocationForReminders({
      members,
      sharing,
      locationSwitch,
      clock: platform.clock,
    }),
  };
  // One family per instance, so one map file, kept in `<data>/maps/` and read in place. What a
  // stopped download left goes at start, while no download runs. A download here and the admin
  // command's share the folder's lock; a file the command installs is read within a second.
  const { store: mapFiles, downloads: mapDownloads } = wireMapFile({
    mapsFolder: platform.mapsFolder,
    diskSpace: platform.diskSpace,
    clock: platform.clock,
    log: platform.logger,
    sources: mapSources,
    reload: {
      reload: () => {
        mapTiles.reload();
        addressIndex.refresh();
        changes.mapChanged();
      },
    },
  });
  sweepMapsFolder(platform.mapsFolder, mapFiles);
  const mapTiles = new PmtilesMapTiles(mapFiles);
  // Address search's index of the map file's names, beside it; built in the background for a map
  // file that has none, so a server starting with one builds it now (docs/location/places.md).
  const addressIndex = new MapFileAddressIndex(mapFiles, { log: platform.logger });
  addressIndex.refresh();
  const geocoding = { userAgent: mapUserAgent(platform.release) };
  // Place names come from the map file only while the family draws it: with a hosted map, members
  // see a map the names may not match (docs/location/maps.md#place-names).
  const nearNames = new TileNearNames(mapTiles, {
    hostedMapInUse: () =>
      families.ids().some((familyId) => familySettings.hostedMap(familyId).provider !== null),
  });
  const locationSettingsService = new LocationSettings({
    settings: familySettings,
    families,
    files: mapFiles,
    downloads: mapDownloads,
    changes,
  });
  const purge = new PurgeHistory({
    families,
    positions,
    periods,
    settings: familySettings,
    transactions,
    clock: platform.clock,
  });

  const purgeReminders = new PurgeReminders({
    families,
    reminders,
    phones: reminderPhones,
    appSessions: platform.appSessions,
    notifications,
    transactions,
    clock: platform.clock,
  });

  function placeExists(placeId: string, recipient: { readonly memberId: string }): boolean {
    const familyId = families.familyOf(recipient.memberId);
    return familyId !== undefined && places.find(familyId, placeId) !== undefined;
  }

  function reminderVisibleTo(reminderId: string, owner: { readonly memberId: string }): boolean {
    const familyId = families.familyOf(owner.memberId);
    return (
      familyId !== undefined && reminders.find(familyId, owner.memberId, reminderId) !== undefined
    );
  }

  return {
    key: LOCATION_MODULE_KEY,
    nameKey: "name",
    // docs/location/spec.md, Permissions: a Parent and a Child both start with edit.
    roleDefaults: { parent: "edit", child: "edit" },
    routes: locationRouteHandlers({
      getLocationSharing: new GetLocationSharing({
        members,
        sharing,
        familySettings,
        clock: platform.clock,
      }),
      changeLocationSharing: new ChangeLocationSharing({ ...changing, familySettings }),
      locationSwitch,
      createTemporaryShare: new CreateTemporaryShare(changing),
      deleteTemporaryShare: new DeleteTemporaryShare(changing),
      markLocationNoticeShown: new MarkLocationNoticeShown(changing),
      getLocationControl: new GetLocationControl({ members, sharing }),
      setLocationControl: new SetLocationControl({
        ...changing,
        choices: connectionsChoiceRows,
        notifications,
      }),
      uploadLocationPositions: new UploadPositions(fromThePhone),
      setLocationPhoneState: new SetPhoneState(fromThePhone),
      listLocationMembers: new ListLocationMembers({
        members,
        sharing,
        positions,
        phoneStates,
        places,
        nearNames,
        clock: platform.clock,
      }),
      getLocationHistory: new GetLocationHistory({
        members,
        sharing,
        positions,
        periods,
        settings: familySettings,
        clock: platform.clock,
      }),
      setLocationWatching: new SetLocationWatching({ watching, clock: platform.clock }),
      locateLocationMember: new LocateMember({
        members,
        sharing,
        push: new PlatformLocatePush(platform.appPush),
        // In memory, as watching is: a restart forgets the minute, which only allows one more ask.
        limit: new RateLimiter([LOCATE_ASKS_PER_MEMBER], platform.clock),
        log: platform.logger,
        clock: platform.clock,
      }),
      deleteLocationHistory: new DeleteLocationHistory({
        members,
        sharing,
        positions,
        locationOff,
        ownTrack,
        connectionTrack,
        reminders,
        audit: new PlatformLocationAudit(platform.audit),
        transactions,
        changes,
        clock: platform.clock,
      }),
      getLocationTile: new GetLocationTile({ tiles: mapTiles }),
      getLocationMap: new GetLocationMap({
        settings: familySettings,
        zooms: mapTiles,
        styles: new ProtomapsStyles(platform.instanceOrigin),
      }),
      locationSettings: locationSettingsService,
      places: {
        listLocationPlaces: new ListPlaces(placeServices),
        addLocationPlace: new AddPlace(placeServices),
        changeLocationPlace: new ChangePlace(placeServices),
        deleteLocationPlace: new DeletePlace(placeServices),
        tickPlaceForConnections: new TickPlaceForConnections(placeServices),
        getLocationPlaceAlerts: new GetPlaceAlerts(placeServices),
        setLocationPlaceAlerts: new SetPlaceAlerts(placeServices),
      },
      reminders: reminderServices,
      searchLocationAddresses: new SearchAddresses({
        settings: familySettings,
        mapFile: addressIndex,
        hosted: {
          maptiler: new MapTilerAddressSearch(geocoding),
          stadia: new StadiaAddressSearch(geocoding),
        },
      }),
      sendLocationCheckIn: new SendCheckIn({
        members,
        places,
        nearNames,
        chat: new PlatformCheckInChat(platform.familyPosts, platform.members),
        notifications,
        transactions,
      }),
      connectionsChoices: new ConnectionsChoices({
        members,
        sharing,
        choices: connectionsChoiceRows,
        placesForConnections,
        consents: connectionsConsents,
        connections: platform.connections,
        notifications,
        transactions,
        settling,
        changes,
        clock: platform.clock,
      }),
      sendingPhone,
    }),
    // A hosted map's style, tiles, fonts and sprites load from its provider's origins
    // (docs/location/maps.md#a-hosted-map); the map file's from the instance alone.
    contentSecurityOrigins: () => locationSettingsService.hostedMapOrigins(),
    eventTypes: locationEvents,
    notificationTypes: [
      notificationType(CONTROL_HANDED_OVER, "controlHandedOver"),
      notificationType(CONTROL_TAKEN_BACK, "controlTakenBack"),
      {
        ...notificationType(CHILD_LOCATION_OFF, "childLocationOff"),
        // Asked at delivery and when the reminder of a silent phone comes: told only while it still holds.
        itemVisibleTo: (childId, recipient) => locationOff.stillOff(childId, recipient.memberId),
      },
      // About the place: told only while it still exists. Who arrived or left was shared with the
      // recipient when it happened, which a later pause doesn't take back.
      { ...notificationType(ARRIVED, "arrived"), itemVisibleTo: placeExists },
      { ...notificationType(LEFT, "left"), itemVisibleTo: placeExists },
      // To its owner alone. Each names the body of who arrived or left itself.
      {
        name: REMINDER,
        titleKey: "notifications.reminder.title",
        settingsLabelKey: "notifications.reminder.settingsLabel",
        audience: "members",
        itemVisibleTo: reminderVisibleTo,
      },
      // To the members the sender picked, who had view or edit when it was sent. Each names the
      // body of its text and place name itself.
      {
        name: CHECK_IN,
        titleKey: "notifications.checkIn.title",
        settingsLabelKey: "notifications.checkIn.settingsLabel",
        audience: "members",
      },
      // Each names the body of its news itself.
      {
        name: CONNECTIONS_NEWS,
        titleKey: "notifications.connections.title",
        settingsLabelKey: "notifications.connections.settingsLabel",
        audience: "members",
      },
      {
        name: YOUR_LOCATION,
        titleKey: "notifications.yourLocation.title",
        settingsLabelKey: "notifications.yourLocation.settingsLabel",
        audience: "members",
      },
    ],
    todayCards: [{ key: "who-is-where", reads: [locationRoutes.listLocationMembers] }],
    search: new PlacesSearch(places),
    linkTarget: new PlacesLinkTarget(places),
    connectionPlaces: {
      mayKnowOf: (memberId, placeId) => {
        const familyId = families.familyOf(memberId);
        return (
          familyId !== undefined &&
          connectionsChoiceRows.of(familyId, memberId).mayKnow &&
          places.find(familyId, placeId)?.connectionsMayKnow === true
        );
      },
      placesFor: (familyId) => placesForConnectionsBody(placesForConnections.execute(familyId)),
      connectionMayKnow: (familyId, connection) =>
        notifications.connectionsNews(
          { kind: "connection-may-know", connectionName: connection.name },
          [...connectionsChoiceRows.chosenBy(familyId)],
        ),
    },
    backgroundWork: {
      start: () => {
        switchUpgrade.upgrade();
        hasStarted = true;
        settling.settleEveryone();
        telling = Promise.all([
          tellHomeOrAwayEnded.execute().catch((error: unknown) => {
            platform.logger.error({ err: error }, "The end of home or away couldn't be told");
          }),
          switchUpgrade.tell().catch((error: unknown) => {
            platform.logger.error({ err: error }, "The change to one switch couldn't be told");
          }),
        ]);
      },
      stop: async () => {
        await Promise.all([telling, settling.delivered()]);
      },
    },
    hourlyChores: [
      { name: "location history purge", run: () => purge.run() },
      { name: "location reminders purge", run: () => purgeReminders.run() },
      {
        name: "location settling",
        // The first run is before the background work starts, which settles everyone itself.
        run: () => {
          if (hasStarted) settling.settleEveryone();
        },
      },
    ],
    // A position is personal, never a shared item kept under their name: everything of the
    // member's goes, as sharer and as viewer; the places they created stay
    // (docs/location/data.md#a-removed-member).
    memberRemoved: ({ tx, familyId, memberId }) => {
      deleteRemovedMembersLocation(tx, familyId, memberId);
      return noFilesToRemove;
    },
    deleteData: ({ tx, familyId }) => {
      deleteLocationData(tx, familyId);
      return {
        ...noFilesToRemove,
        // The hosted map went with the settings, and with it its origins in the web's policy.
        afterCommit: () => {
          locationSettingsService.forgetHostedMap();
        },
      };
    },
    // Who sees whom follows each member's permission: a new Parent starts seeing every Child
    // without control, a member set to none stops being seen or seeing, one set back starts again,
    // and one set from edit to view stops sharing. The sharing periods follow at once.
    memberProfilesChanged: ({ familyId }) => {
      sharing.reconcileFamily(familyId, platform.clock.now());
      settling.settleFamily(familyId);
    },
    permissionChanged: ({ familyId }) => {
      sharing.reconcileFamily(familyId, platform.clock.now());
      settling.settleFamily(familyId);
    },
  };
}

function notificationType(name: string, keyName: string): ModuleNotificationType {
  return {
    name,
    titleKey: `notifications.${keyName}.title`,
    bodyKey: `notifications.${keyName}.body`,
    settingsLabelKey: `notifications.${keyName}.settingsLabel`,
    audience: "members",
  };
}

function placesForConnectionsBody({
  places,
  members,
}: ReturnType<PlacesForConnections["execute"]>): PlacesForConnectionsBody {
  return {
    places: places.map(({ id, name, icon }) => ({ id, name, icon })),
    members: members.map(({ memberId, places: at }) => ({ memberId, places: [...at] })),
  };
}
