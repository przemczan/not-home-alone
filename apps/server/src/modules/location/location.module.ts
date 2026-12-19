import { LOCATION_MODULE_KEY, locationEvents } from "@nothomealone/contracts";
import {
  noFilesToRemove,
  type ModuleDefinition,
  type ModuleMember,
  type ModuleNotificationType,
  type ModulePlatform,
} from "../../platform/modules/index.ts";
import { locationRouteHandlers } from "./adapters/http/location-handlers.ts";
import { LiveLocationChanges } from "./adapters/live-updates/live-location-changes.ts";
import {
  CONTROL_HANDED_OVER,
  CONTROL_TAKEN_BACK,
  PlatformLocationNotifications,
} from "./adapters/notifications/platform-location-notifications.ts";
import {
  deleteLocationData,
  deleteRemovedMembersLocation,
} from "./adapters/sqlite/location-data.ts";
import { SqliteSharingPeriodRepository } from "./adapters/sqlite/sqlite-sharing-period-repository.ts";
import { SqliteSharingSettingsRepository } from "./adapters/sqlite/sqlite-sharing-settings-repository.ts";
import { SqliteTemporaryShareRepository } from "./adapters/sqlite/sqlite-temporary-share-repository.ts";
import { SqliteTransactionRunner } from "./adapters/sqlite/sqlite-transaction-runner.ts";
import { ChangeLocationSharing } from "./application/change-location-sharing.ts";
import { FamilySharing } from "./application/family-sharing.ts";
import { GetLocationSharing } from "./application/get-location-sharing.ts";
import { MarkLocationNoticeShown } from "./application/mark-location-notice-shown.ts";
import { SetLocationControl } from "./application/set-location-control.ts";
import { CreateTemporaryShare, DeleteTemporaryShare } from "./application/temporary-shares.ts";
import type { Members, NamedLocationMember } from "./ports/members.ts";

/**
 * The composition root of location: the family map's sharing, who sees whom, and a Child's
 * "Decides about their own location" (docs/location/spec.md). Positions, history, the map and
 * places come with the later parts of build-plan 14.
 */
export function createLocationModule(platform: ModulePlatform): ModuleDefinition {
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
  const transactions = new SqliteTransactionRunner(platform.database.sqlite);
  const changes = new LiveLocationChanges(platform.liveEvents);
  const sharing = new FamilySharing({ members, settings, temporaryShares, periods });
  const changing = {
    members,
    settings,
    temporaryShares,
    sharing,
    transactions,
    changes,
    clock: platform.clock,
  };

  return {
    key: LOCATION_MODULE_KEY,
    nameKey: "name",
    // docs/location/spec.md, Permissions: a Parent and a Child both start with edit.
    roleDefaults: { parent: "edit", child: "edit" },
    routes: locationRouteHandlers({
      getLocationSharing: new GetLocationSharing({ members, sharing, clock: platform.clock }),
      changeLocationSharing: new ChangeLocationSharing(changing),
      createTemporaryShare: new CreateTemporaryShare(changing),
      deleteTemporaryShare: new DeleteTemporaryShare(changing),
      markLocationNoticeShown: new MarkLocationNoticeShown(changing),
      setLocationControl: new SetLocationControl({
        ...changing,
        notifications: new PlatformLocationNotifications(platform.notifications),
      }),
    }),
    eventTypes: locationEvents,
    notificationTypes: [
      notificationType(CONTROL_HANDED_OVER, "controlHandedOver"),
      notificationType(CONTROL_TAKEN_BACK, "controlTakenBack"),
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
      return noFilesToRemove;
    },
    // Who sees whom follows each member's permission: a new Parent starts seeing every Child
    // without control, a member set to none stops being seen or seeing, one set back starts again,
    // and one set from edit to view stops sharing. The sharing periods follow at once.
    memberProfilesChanged: ({ familyId }) => {
      sharing.reconcileFamily(familyId, platform.clock.now());
    },
    permissionChanged: ({ familyId }) => {
      sharing.reconcileFamily(familyId, platform.clock.now());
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
