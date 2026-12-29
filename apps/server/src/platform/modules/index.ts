// What a module's index.ts builds its definition from, and what other parts of the platform ask of
// the modules (docs/modules/spec.md).
export {
  moduleRoute,
  noFilesToRemove,
  type AccessLostContext,
  type DataRemoved,
  type FamilyPost,
  type FamilyPosted,
  type FamilyPostRefusal,
  type FoundItem,
  type ItemMadeThrough,
  type ItemsMadeThrough,
  type LinkedItem,
  type LinkTargetContext,
  type MemberProfilesChangedContext,
  type MemberRemovedContext,
  type MemberStorageUse,
  type MemberTimeZonesChangedContext,
  type ModuleAdminAlerts,
  type ModuleBackgroundWork,
  type ModuleConnections,
  type ConnectionTask,
  type ConnectionTaskAdded,
  type ModuleConnectionTasks,
  type ModuleDataContext,
  type ModuleDefinition,
  type ModuleDiskSpace,
  type ModuleFactory,
  type ModuleAppSessions,
  type ModuleFamilyPosts,
  type ModuleFamilyPostTarget,
  type ModuleFiles,
  type ModuleConnectionPlaces,
  type ModuleConnectionPlacesChoice,
  type ModuleLinks,
  type ModuleLinkTarget,
  type ModuleMadeThrough,
  type ModuleMember,
  type ModuleMemberBirthday,
  type ModuleMemberHolder,
  type ModuleMembers,
  type ModuleNotificationType,
  type ModulePartSwitch,
  type ModulePlatform,
  type ModuleRoute,
  type ModuleSeal,
  type ModuleSeals,
  type ModuleSearch,
  type ModuleSettings,
  type ModuleSwitchStates,
  type ModuleTimeZones,
  type ModuleTodayCard,
  type ModuleWebhooks,
  type NamedConnection,
  type Permission,
  type PermissionChangedContext,
  type RoleDefaults,
  type SearchContext,
  type ThroughConnection,
} from "./module-definition.ts";
export {
  assistantAction,
  oldAndNew,
  type AssistantAction,
  type AssistantActionEffect,
  type AssistantAnswer,
  type AssistantContext,
  type AssistantItemReader,
  type ModuleAssistantActions,
  type TextWriter,
  type WrittenBy,
} from "./assistant-actions.ts";
export { createConnectionActionHandlers } from "./connection-action-routes.ts";
export { HandledRequests } from "./handled-requests.ts";
export { createWhoIsHomeHandlers } from "./who-is-home-routes.ts";
export type { AppPushRequest, ModuleAppPush } from "../notifications/web-push/app-push.ts";
export type {
  ByteRange,
  FileStorage,
  NewFileDetails,
  StoredFile,
} from "../storage/file-storage.ts";
export {
  DISPLAY_SIZE,
  MediaProcessingBusy,
  THUMBNAIL_SIZE,
  type MediaCopies,
  type MediaFile,
  type MediaSource,
  type ModuleMedia,
  type PreparedMedia,
} from "../media/index.ts";
export { MadeThroughRecord } from "./made-through.ts";
export { createMemberBarHandlers } from "./member-bar-routes.ts";
export { MemberBars } from "./member-bars.ts";
export { MemberProfilesChange } from "./member-profiles-change.ts";
export { MemberRemoval } from "./member-removal.ts";
export { MemberTimeZonesChange } from "./member-time-zones-change.ts";
export { ModuleDataDeletion } from "./module-data-deletion.ts";
export { MemberPermissionChanged } from "./member-permission-changed.ts";
export {
  ModulePermissions,
  type MemberModulePermission,
  type PermissionChangeOrigin,
  type PermissionHolder,
} from "./module-permissions.ts";
export { FamilyPostRefused, ModuleFamilyPoster } from "./module-family-posts.ts";
export { ModuleLinkResolver } from "./module-links.ts";
export { ModuleRegistrationError, ModuleRegistry } from "./module-registry.ts";
export { ModuleSwitched } from "./module-switched.ts";
export { ModuleRequiresModule, ModuleSwitches } from "./module-switches.ts";
export {
  createModulesPlatform,
  type ModulesPlatform,
  type ModulesPlatformDependencies,
} from "./modules-platform.ts";
