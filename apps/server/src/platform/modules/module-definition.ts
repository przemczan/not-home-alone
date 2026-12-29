import type {
  CreateTask,
  LiveEventDefinition,
  ModuleRouteDefinition,
  Permission,
  ResolvedLink,
  StoredLink,
  PlacesForConnections,
  WebhookEndReason,
} from "@nothomealone/contracts";
import type { Language } from "@nothomealone/translations";
import type { AuditLog } from "../audit/audit-log.ts";
import type { Clock } from "../clock.ts";
import type { Database, Db } from "../database/open.ts";
import type { Transactions } from "../database/transactions.ts";
import type { Email } from "../email/index.ts";
import type { HourlyChore } from "../hourly-chores.ts";
import { untypedHandler, type AnyRouteHandler, type RouteHandler } from "../http/routes.ts";
import type { ModuleAudience } from "../live-updates/audience-filter.ts";
import type { LiveEventFields, LiveEvents } from "../live-updates/live-events.ts";
import type { Logger } from "../logger.ts";
import type { ModuleMedia } from "../media/module-media.ts";
import type {
  ModuleNotifications,
  NotificationRecipient,
} from "../notifications/notification-recipients.ts";
import type { ModuleReminders, ReminderEntry } from "../notifications/reminders.ts";
import type { ModuleAppPush } from "../notifications/web-push/app-push.ts";
import type { OutgoingFetch } from "../outgoing-requests/outgoing-fetch.ts";
import type { OutgoingRequests } from "../outgoing-requests/outgoing-request.ts";
import type { FileStorage } from "../storage/file-storage.ts";
import type { ModuleUploads } from "../storage/uploads/module-uploads.ts";
import type { ModuleAssistantActions, TextWriter } from "./assistant-actions.ts";

export type { Permission };

/** The permission each role starts with on a module (docs/modules/decisions/0010-permissions-and-role-defaults.md). */
export interface RoleDefaults {
  readonly parent: Permission;
  readonly child: Permission;
}

/** One of a module's routes: its contract and the handler that answers it. */
export interface ModuleRoute {
  readonly route: ModuleRouteDefinition;
  readonly handler: AnyRouteHandler;
}

/** Pairs a module route with its handler, typed from the route's contract. */
export function moduleRoute<const Route extends ModuleRouteDefinition>(
  route: Route,
  handler: NoInfer<RouteHandler<Route>>,
): ModuleRoute {
  return { route, handler: untypedHandler<Route>(handler) };
}

/** What a module's data handlers run in: the platform's open transaction, for one family. */
export interface ModuleDataContext {
  /** The transaction the platform runs the change in; every write of the handler goes through it. */
  readonly tx: Db;
  readonly familyId: string;
}

export interface MemberRemovedContext extends ModuleDataContext {
  /** The member being removed. */
  readonly memberId: string;
}

export interface MemberTimeZonesChangedContext extends ModuleDataContext {
  /** The members whose reminders' time zone may have changed: their own, or the family's. */
  readonly memberIds: readonly string[];
}

export interface MemberProfilesChangedContext extends ModuleDataContext {
  /** The members whose profile may have changed: one who joined, or whose birthday changed. */
  readonly memberIds: readonly string[];
}

export interface AccessLostContext extends ModuleDataContext {
  /** The member whose permission on the module became none, or null when it was switched off. */
  readonly memberId: string | null;
}

export interface PermissionChangedContext extends ModuleDataContext {
  /** The member whose own permission on the module changed. */
  readonly memberId: string;
}

/**
 * What a data handler leaves for the platform: files on disk can't roll back with the database, so
 * the platform removes them through the storage port once the transaction commits
 * (docs/modules/decisions/0012-removed-member-handler.md).
 */
export interface DataRemoved {
  /** The files to remove after the commit, as the storage port names them. */
  readonly filesToRemove: readonly string[];
  /**
   * What the module does once the transaction commits, before the files are unlinked, such as
   * publishing its live events (docs/modules/decisions/0013-module-contract-as-built.md). One that
   * throws is logged and never stops the others.
   */
  readonly afterCommit?: () => void;
}

/**
 * A kind of notification a module, or the platform, sends (docs/notifications/spec.md#the-domain).
 * Its texts are translation keys, in the module's own namespace or the platform's `notifications`.
 */
export interface ModuleNotificationType {
  /** Kebab-case; the full type is `<moduleKey>.<name>`, or the name alone for a platform type. */
  readonly name: string;
  readonly titleKey: string;
  readonly bodyKey?: string;
  /** The type's name on the member's notification settings page; the title's key when left out. */
  readonly settingsLabelKey?: string;
  /** `admins` only for a platform type: a module's notifications go to members. */
  readonly audience: "members" | "admins";
  /**
   * Whether a member may have the type emailed to them; true when left out. Chat's types offer
   * none (docs/chat/decisions/0006-no-email.md, docs/notifications/decisions/0009-email-channel.md).
   */
  readonly offersEmail?: boolean;
  /**
   * Whether the member may see the item now, such as a private item only its owner sees. Asked at
   * every delivery, and again when a reminder fires; left out, every member who may see the module
   * may see the item.
   */
  itemVisibleTo?(itemId: string, member: NotificationRecipient): boolean;
  /**
   * For a repeating item's reminders: the member's reminders for the item's next occurrence, each
   * of a moment after `after`. Asked in the timer's transaction once the member's last stored
   * reminder of the item is used up; a one-off or deleted item answers none.
   */
  nextReminders?(context: NextRemindersContext): readonly ReminderEntry[];
}

/** What a type's `nextReminders` is asked with. */
export interface NextRemindersContext extends ModuleDataContext {
  readonly itemId: string;
  readonly memberId: string;
  /** Only moments after it count: the used-up reminder's, or 15 minutes ago when that is later. */
  readonly after: Date;
}

/**
 * A card the module shows on the Today screen (docs/modules/spec.md#today-cards). The web renders
 * it from the surface's `todayCard`; the server declares what it reads, so a client such as the
 * Android Today knows each card's routes. A card reads only its module's own view GET routes, the
 * module's pages' own route gate, so it adds no access rule of its own.
 */
export interface ModuleTodayCard {
  /** Kebab-case, unique within the module. */
  readonly key: string;
  /** The module's own routes the card reads: each a GET with view access. */
  readonly reads: readonly ModuleRouteDefinition[];
}

/** What a module's search is asked with: the member an assistant searches for, and the words. */
export interface SearchContext {
  readonly familyId: string;
  readonly member: ModuleMemberHolder;
  /** As it was typed, trimmed; never empty. */
  readonly query: string;
  /** The most items the search can use. */
  readonly limit: number;
  /** Whether the outside calendars the member reads count too. */
  readonly outsideCalendars: boolean;
  /** As `AssistantContext.reaches`: whether what an item links to may be searched and shown. */
  readonly reaches: (moduleKey: string) => boolean;
}

/** An item a search found, as a link to it shows, with what tells it apart. */
export interface FoundItem extends LinkedItem {
  /** What it is, such as `task`: one of the module's readers' kinds where `read` opens it. */
  readonly kind: string;
  readonly itemId: string;
  /** A short piece of its text, cut by the platform; empty when it has none. */
  readonly text: string;
  readonly writer: TextWriter;
}

/**
 * The module's results in an assistant's `find` (docs/integrations/assistants.md#actions), asked
 * only while the assistant may see the module. It holds what an assistant may be told, which can be
 * less than the member sees, such as chat's direct messages.
 */
export interface ModuleSearch {
  /** The items that match the query, best first. */
  find(context: SearchContext): readonly FoundItem[];
}

/** What a module's link target is asked with: the member who reads the link, and the item's id. */
export interface LinkTargetContext {
  readonly familyId: string;
  readonly member: ModuleMemberHolder;
  readonly itemId: string;
}

/** A linked item as the member sees it now. */
export interface LinkedItem {
  /** The item's title, at most 200 characters; empty when it has none. */
  readonly title: string;
  /** The item's address in the web app, such as `/notes/<id>`: a path of this app only. */
  readonly path: string;
}

/**
 * How a module answers links to its items (docs/modules/decisions/0017-links-as-built.md): one per
 * module, as a stored link holds only the module's key and the item's id.
 */
export interface ModuleLinkTarget {
  /**
   * The item's title and address, or nothing when it is gone or the member may not see it, by the
   * module's own visibility rule. Asked only while the module is on and the member's permission
   * isn't none.
   */
  resolve(context: LinkTargetContext): LinkedItem | undefined;
}

/**
 * A message into the family's shared conversation, such as a check-in posted to the family chat
 * (docs/modules/decisions/0019-slots-offered-through-the-shell-and-the-platform.md).
 */
export interface FamilyPost {
  readonly familyId: string;
  /** Who posts it, as whom it shows. */
  readonly author: ModuleMemberHolder;
  /** The posting module's own key, kept with the message: members' assistants never see it. */
  readonly postedByModule: string;
  /** The message's plain text, trimmed and not empty. */
  readonly text: string;
  /** A link to an item, such as a family place; never to something only the author may open. */
  readonly link?: StoredLink | undefined;
}

/**
 * How a module takes family posts from the others, such as chat into its General conversation:
 * one module fills it, and the platform routes posts to it while it is on and the author has
 * `needs` on it, so the posting module never names it.
 */
export interface ModuleFamilyPostTarget {
  /** The author's permission on this module a post needs. */
  readonly needs: Exclude<Permission, "none">;
  /**
   * Posts the message as its author, through the module's own rules, inside the caller's open
   * transaction on the shared connection; anything it sends out, such as a push, waits in the
   * answer's `afterCommit`. It throws when its own rules refuse, which rolls the caller's
   * transaction back.
   */
  post(post: FamilyPost): FamilyPosted;
}

/**
 * What a family post leaves for its caller: only the caller knows when its transaction commits, so
 * the target can't send anything out itself.
 */
export interface FamilyPosted {
  /**
   * What the target sends out once the caller's transaction committed, such as its live events and
   * its notifications; never called after a rollback. It never rejects: a channel that fails is
   * the target's to log.
   */
  afterCommit(): Promise<void>;
}

/**
 * What connections, such as Home Assistant, may know of the places members are at, for the module
 * that keeps the members' choice and the places
 * (docs/integrations/decisions/0008-places-for-connections.md).
 */
export interface ModuleConnectionPlaces {
  /**
   * Whether the member lets connections know and the place is ticked, both now. The module's events
   * with the `connections` audience reach a connection only while it holds.
   */
  mayKnowOf(memberId: string, placeId: string): boolean;
  /** The ticked places and the members who chose it; everyone `unknown` with the module off. */
  placesFor(familyId: string): PlacesForConnections;
  /**
   * Tells the members who chose it that one more connection may know. A failure is the caller's to
   * log.
   */
  connectionMayKnow(familyId: string, connection: NamedConnection): Promise<void>;
}

/** The choice as another module reads it; nobody chose it without the module that keeps it. */
export interface ModuleConnectionPlacesChoice {
  /** Whether connections may know of the member at the place now. */
  mayKnowOf(memberId: string, placeId: string): boolean;
  /** Tells the members who chose it that one more connection may know; never throws. */
  connectionMayKnow(connection: NamedConnection): void;
}

/**
 * How the module that sends events to other addresses takes them (docs/integrations/webhooks.md),
 * so the modules that publish them never know of it.
 */
export interface ModuleWebhooks {
  /** Whether an admin can choose events of the type for a webhook. */
  canChoose(eventType: string): boolean;
  /** Keeps the event, in the open transaction of its change, for each webhook that wants it. */
  record(event: LiveEventFields, audience: ModuleAudience): void;
  /** The webhooks told who arrives at a place or leaves it, by when they were made. */
  thatMayKnowWhoIsHome(): readonly NamedConnection[];
  /** The names of the webhooks an admin must choose events for again, by when they were made. */
  toSetUpAgain(): readonly string[];
  /** Drops what waits from a module being switched off, in the transaction of the switch. */
  moduleSwitchedOff(moduleKey: string): void;
}

/** Work a module does in the background for as long as the server serves. */
export interface ModuleBackgroundWork {
  /** Called once, when the app is ready to serve. */
  start(): void;
  /** Resolves once nothing of it runs any more; the database closes after it. */
  stop(): Promise<void>;
}

/** Alerts a module sends to the admins, which the platform words and delivers. */
export interface ModuleAdminAlerts {
  /** A webhook was switched off by the server itself; never throws. */
  webhookSwitchedOff(webhook: { readonly name: string; readonly reason: WebhookEndReason }): void;
  /**
   * Home or away ended with the update (docs/integrations/decisions/0008-places-for-connections.md):
   * which connections to update and which webhooks to set up again, each only if there are any.
   */
  homeOrAwayEnded(): Promise<void>;
}

/** A connection, as members are told of it. */
export interface NamedConnection {
  readonly id: string;
  readonly name: string;
}

/** The family's connections, webhooks included, as a module reads them. */
export interface ModuleConnections {
  /** Those with the ability "Know which places members are at" now, by when they were made, then the webhooks. */
  thatMayKnowWhoIsHome(): readonly NamedConnection[];
}

/** A task a connection asks for: always shared, never repeating and never with points. */
export interface ConnectionTask {
  readonly familyId: string;
  /** Who makes it, as whom it shows. */
  readonly connection: NamedConnection;
  readonly details: Pick<
    CreateTask,
    "title" | "description" | "category" | "priority" | "assigneeId" | "dueDate" | "dueTime"
  >;
}

/** A task added for a connection, and what its caller runs once the transaction committed. */
export interface ConnectionTaskAdded {
  readonly taskId: string;
  /** Sends the task's live event and tells its assignee; never called after a rollback. */
  afterCommit(): Promise<void>;
}

/**
 * How the module that keeps tasks takes one from a connection with the ability "Create tasks"
 * (docs/integrations/home-assistant.md#creating-a-task). The platform checks the ability, the
 * module's switch and the connection's permission first.
 */
export interface ModuleConnectionTasks {
  /**
   * Adds the task inside the caller's open transaction on the shared connection. Throws the
   * problem to answer for a task its rules refuse, such as `assignee-not-allowed`.
   */
  add(task: ConnectionTask): ConnectionTaskAdded;
}

/** One member's files in a module, removed members included. */
export interface MemberStorageUse {
  readonly memberId: string;
  readonly bytes: number;
  readonly fileCount: number;
}

/**
 * The files a module keeps through the storage port (docs/modules/decisions/0013-module-contract-as-built.md):
 * read whether the module is on or off, as its files stay on disk either way.
 */
export interface ModuleFiles {
  /**
   * Whether the file is one of the module's, which only its own route serves: the generic
   * `/api/v1/files/:fileId` answers `not-found` for it.
   */
  owns(context: ModuleDataContext, fileId: string): boolean;
  /** How many files and bytes each member has in the module, for Settings › Files. */
  storageUse(context: ModuleDataContext): readonly MemberStorageUse[];
}

/** The module's family settings (set by admins) and member settings; filled by the first module with settings. */
export interface ModuleSettings {
  readonly family: readonly string[];
  readonly member: readonly string[];
}

/** A part of the module that can be switched apart; switching it comes later (product 0013). */
export interface ModulePartSwitch {
  readonly key: string;
}

/**
 * Everything the platform knows of a module (docs/modules/decisions/0001-module-definition.md),
 * exported from the module's `index.ts`: the platform reads only this, never its internals. The
 * required fields are the contract's checklist every module meets now; the optional ones are typed
 * for the parts that fill them and read by nothing yet.
 */
export interface ModuleDefinition {
  /** Kebab-case, unique among the modules; also its translation namespace. */
  readonly key: string;
  /** The module's name, as a key in its own translation namespace. */
  readonly nameKey: string;
  readonly roleDefaults: RoleDefaults;
  /**
   * Only admins have the module (docs/architecture/decisions/0022-webhooks-and-connections.md):
   * edit for each of them and none for everyone else, whatever `roleDefaults` says, and nobody can
   * set a member's permission on it.
   */
  readonly adminsOnly?: true;
  /**
   * The keys of the modules it can only be on with (docs/modules/decisions/0016-required-modules.md):
   * switching it on while one of them is off is refused, and switching one of them off switches it
   * off too, in the same transaction.
   */
  readonly requires?: readonly string[];
  /**
   * Every route of the module; each names this module and needs view or edit, or is a GET with
   * secret-link access, which answers with no session and checks the secret in its path itself
   * (docs/modules/decisions/0015-secret-link-access.md).
   */
  readonly routes: readonly ModuleRoute[];
  /**
   * The live update events that reach screens (docs/live-updates/decisions/0001-websocket-with-replay.md),
   * each made with `defineLiveEvent` as `<key>.<name>`: the only types the module may publish.
   */
  readonly eventTypes: readonly LiveEventDefinition[];
  /**
   * Deletes a removed member's private items and keeps their shared ones, called for every module,
   * on or off, in the removal's transaction (docs/modules/decisions/0012-removed-member-handler.md).
   */
  memberRemoved(context: MemberRemovedContext): DataRemoved;
  /**
   * Deletes every row of the module, which an admin asks for on a switched-off module
   * (docs/modules/decisions/0006-data-of-a-switched-off-module.md).
   */
  deleteData(context: ModuleDataContext): DataRemoved;
  /**
   * Re-times these members' future reminders, called for every module, on or off, in the
   * transaction of the change: for the member when their own zone changes in their profile, and
   * for every member when the family zone changes, as it may be an input to anyone's reminders
   * (docs/modules/decisions/0013-module-contract-as-built.md). It promises nothing about which zone
   * changed, so a module re-syncs from the zones it reads now.
   */
  memberTimeZonesChanged?(context: MemberTimeZonesChangedContext): void;
  /**
   * Re-syncs what the module works out from these members' profiles, such as birthday reminders,
   * called for every module, on or off, in the transaction of the change: when a member is added
   * to the family, and when a member's profile birthday changes
   * (docs/modules/decisions/0014-member-change-hooks.md). It promises nothing about what changed,
   * so a module re-syncs from the profiles it reads now, the same call twice doing nothing more;
   * never a diff. Apart from `memberTimeZonesChanged`, as a module may care for one and not the other.
   */
  memberProfilesChanged?(context: MemberProfilesChangedContext): void;
  /**
   * Ends what lets someone reach the module's data with no session, such as the calendar's feed
   * link, called in the transaction of the change, so it stops at once: for a member whose
   * effective permission on the module becomes none by any path (their own permission, their
   * role's default, or a change of role), and with `memberId` null when the module is switched off
   * (docs/modules/decisions/0014-member-change-hooks.md). A removed member is `memberRemoved`'s.
   */
  accessLost?(context: AccessLostContext): void;
  /**
   * Re-syncs what the module works out from who may see what, such as Location's sharing periods,
   * called in the transaction of the change, after `accessLost`, whenever a member's permission on
   * the module changes to any level; the permissions read in it are the new ones
   * (docs/modules/decisions/0014-member-change-hooks.md). It promises nothing about what changed.
   */
  permissionChanged?(context: PermissionChangedContext): void;
  readonly notificationTypes?: readonly ModuleNotificationType[];
  /** The module's cards on the Today screen, checked at start against its routes. */
  readonly todayCards?: readonly ModuleTodayCard[];
  readonly search?: ModuleSearch;
  /** What assistants, such as Claude, may do in the module as their member. */
  readonly assistant?: ModuleAssistantActions;
  /** How links to the module's items resolve, for a module whose items other modules link to. */
  readonly linkTarget?: ModuleLinkTarget;
  /** Takes family posts from the other modules; at most one module fills it. */
  readonly familyPost?: ModuleFamilyPostTarget;
  /** What connections may know of the places members are at; at most one module fills it. */
  readonly connectionPlaces?: ModuleConnectionPlaces;
  /** Takes tasks from connections; at most one module fills it. */
  readonly connectionTasks?: ModuleConnectionTasks;
  /** Sends the modules' events to other addresses; at most one module fills it. */
  readonly webhooks?: ModuleWebhooks;
  /** Work that runs from the server's start to its stop, whether the module is on or off. */
  readonly backgroundWork?: ModuleBackgroundWork;
  readonly settings?: ModuleSettings;
  readonly partSwitches?: readonly ModulePartSwitch[];
  /** The files the module keeps, for a module that stores files. */
  readonly files?: ModuleFiles;
  /**
   * Work the module does on its own every hour, such as deleting what is past its time, run with
   * the platform's chores whether the module is on or off.
   */
  readonly hourlyChores?: readonly HourlyChore[];
  /**
   * The origins outside the instance the web's pages load from now, such as a hosted map's
   * (docs/location/maps.md#a-hosted-map), added to the Content Security Policy's `connect-src` and
   * `img-src` while the module is on. Asked for every answer, so it is cheap; a change shows from
   * the next page load. Workers, scripts and styles stay the instance's own. A worker keeps the
   * policy its own script came with, so a worker that fetches from these origins, such as
   * MapLibre's, must be served uncached for a change to reach it.
   */
  contentSecurityOrigins?(): readonly string[];
}

/** A member of the family as a module sees them: never a removed one. */
export interface ModuleMember {
  readonly memberId: string;
  readonly displayName: string;
  readonly role: "parent" | "child";
  /**
   * Whether a Parent or an admin disabled the member: they can't sign in, and nothing they hold
   * opens the module meanwhile, such as a feed link, though it isn't ended.
   */
  readonly disabled: boolean;
  /**
   * The member's profile birthday, a date without a time zone: a day and month, with the year when
   * the member wants their age shown (docs/accounts-and-access/decisions/0020-profile-birthday.md).
   */
  readonly birthday: ModuleMemberBirthday | null;
  /** When the member joined the family, such as where chat's unread messages start for them. */
  readonly joinedAt: Date;
  /**
   * The member's language, or the instance's default while they chose none, for text a module
   * writes in their name, such as Location's check-in posted to the family chat.
   */
  readonly language: Language;
}

/** A profile birthday as a module sees it. */
export interface ModuleMemberBirthday {
  readonly day: number;
  readonly month: number;
  readonly year?: number | undefined;
}

/** Whose module permission a module asks for: a member's id, role and whether they are an admin. */
export interface ModuleMemberHolder {
  readonly memberId: string;
  readonly role: "parent" | "child";
  readonly isAdmin: boolean;
}

/**
 * A member's sessions in the mobile app, for a module that needs to know which of their phones it
 * can count on, such as Location's reminders (docs/location/decisions/0011-reminders-at-a-place.md).
 */
export interface ModuleAppSessions {
  /** The ids of the member's app sessions that haven't ended; none is ever on a shared device. */
  liveOf(memberId: string): readonly string[];
}

/**
 * The family's members and their module permissions, which a module's own rules need, such as
 * who a task may be given to (docs/modules/decisions/0013-module-contract-as-built.md).
 */
export interface ModuleMembers {
  /** The member, or undefined for a removed or unknown one. */
  find(memberId: string): ModuleMember | undefined;
  /** Every member of the family who isn't removed, in no particular order. */
  list(): readonly ModuleMember[];
  /** The family's Parents who aren't removed, in no particular order, such as who approves a task. */
  parents(): readonly ModuleMember[];
  /** The member's permission on the module: the one set for them, otherwise their role's default. */
  permissionFor(member: ModuleMemberHolder, moduleKey: string): Permission;
}

/**
 * The time zones a module reads its wall-clock dates in (docs/modules/decisions/0013-module-contract-as-built.md),
 * each read through the caller's transaction, as the reminders port writes, so a change of zone and
 * the work that reads it never disagree.
 */
export interface ModuleTimeZones {
  /** The family's IANA time zone: the one set in Settings, otherwise the server's. */
  family(tx: Db): string;
  /** The member's own IANA time zone, set in their profile, otherwise the family's (accounts 0025). */
  ofMember(tx: Db, memberId: string): string;
}

/**
 * Whether a module is on, for a module whose rules change with another one's switch, such as tasks
 * adding no points while rewards is off (docs/modules/decisions/0016-required-modules.md).
 */
export interface ModuleSwitchStates {
  isOn(moduleKey: string): boolean;
}

/**
 * Resolves a link to another module's item: how a module that stores links, such as chat, reaches
 * that item without importing the other module (docs/modules/decisions/0008-links-between-modules.md),
 * as the import rules forbid (docs/architecture/decisions/0004-module-layers.md: `module-boundaries`,
 * and `web-layers` on the web).
 */
export interface ModuleLinks {
  /**
   * The link as the member sees it now: the item's title and address, its module switched off, or
   * not available. It takes no `tx` and is synchronous on purpose: it reads through the single
   * shared SQLite connection, so it sees the caller's open transaction. An async adapter would
   * break this.
   */
  resolve(member: ModuleMemberHolder, link: StoredLink): ResolvedLink;
}

/**
 * Why a member can't post to the family now: no module takes family posts or it is switched off,
 * or the member's permission on it is below what a post needs.
 */
export type FamilyPostRefusal = "switched-off" | "permission-too-low";

/**
 * Posts to the family's shared conversation through whichever module takes family posts
 * (docs/modules/decisions/0019-slots-offered-through-the-shell-and-the-platform.md), so a module
 * that posts, such as Location's check-ins, never imports or names it.
 */
export interface ModuleFamilyPosts {
  /** Why the member can't post now, or undefined when they can: checked before anything is sent. */
  refusal(member: ModuleMemberHolder): FamilyPostRefusal | undefined;
  /**
   * Posts in the caller's open transaction, as `ModuleFamilyPostTarget.post` does, and answers what
   * the caller runs once it commits; throws `FamilyPostRefused` when `refusal` would answer one.
   */
  post(post: FamilyPost): FamilyPosted;
}

/** Encrypts what a module must read again but the database alone mustn't give away. */
export interface ModuleSeal {
  /** The text sealed for a context, such as the id of the item it belongs to. */
  seal(text: string, context: string): Buffer;
  /** The text, or undefined when it was sealed for another context, module or secret key. */
  open(sealed: Uint8Array, context: string): string | undefined;
}

export interface ModuleSeals {
  /** The module's own seal: another module's can't open what it sealed. */
  of(moduleKey: string): ModuleSeal;
}

/** A connection an item was added or changed through, such as Home Assistant or a member's assistant. */
export interface ThroughConnection {
  readonly id: string;
  /** Its name now, or its last one once it has ended. */
  readonly name: string;
  /** The member an assistant acts as; null for an integration session. */
  readonly memberId: string | null;
}

/** The connections an item was added and last changed through; each left out when directly. */
export interface ItemMadeThrough {
  readonly addedThrough?: ThroughConnection;
  readonly changedThrough?: ThroughConnection;
}

/**
 * What a module's items were made through (docs/integrations/spec.md#what-an-item-was-made-through).
 * A repository tells it of every item it writes, on the connection the module's transactions run
 * on; the platform knows whether a connection asked for the write.
 */
export interface ItemsMadeThrough {
  added(itemId: string): void;
  /**
   * An item made out of another, such as a repeating task's next copy: it keeps what that one was
   * added through, whoever's change made it.
   */
  continued(itemId: string, fromItemId: string): void;
  /** A change made directly takes away what the item was last changed through. */
  changed(itemId: string): void;
  removed(itemIds: readonly string[]): void;
  /** What each of the items was made through; an item made directly has no entry. */
  of(itemIds: readonly string[]): ReadonlyMap<string, ItemMadeThrough>;
}

export interface ModuleMadeThrough {
  /** The record of the module's own items. */
  of(moduleKey: string): ItemsMadeThrough;
}

/** The platform's ports, which it gives each module's composition root. */
export interface ModulePlatform {
  /** The instance's database, which the module's SQLite adapters keep its own tables in. */
  readonly database: Database;
  readonly clock: Clock;
  /**
   * Runs the module's work in one transaction on the shared connection. A change whose event a
   * webhook may choose publishes it in here.
   */
  readonly transactions: Transactions;
  /** Sends the module's events to open screens and connections, filtered by permission. */
  readonly liveEvents: LiveEvents;
  /** The storage port: the module's only way to store, read and delete files. */
  readonly files: FileStorage;
  /** Claims members' finished uploads, which then become the module's files. */
  readonly uploads: ModuleUploads;
  /**
   * Prepares images and videos members share: the original without its metadata, as the files the
   * module stores, with a thumbnail and a display copy; one file at a time over the whole server.
   */
  readonly media: ModuleMedia;
  /** Sends the module's notifications, and withdraws them when their item goes. */
  readonly notifications: ModuleNotifications;
  /**
   * Pushes to a member's mobile app outside the notification types, such as Location's "locate
   * now" (docs/location/decisions/0007-live-position-and-locate-now.md): to the app's registrations
   * only, past the switches and quiet hours, never in the in-app list or emailed.
   */
  readonly appPush: ModuleAppPush;
  /** Which of a member's sessions are the mobile app's on a phone of their own. */
  readonly appSessions: ModuleAppSessions;
  /**
   * Sends an email in the shared layout, only while an admin has set a mail server
   * (docs/architecture/decisions/0020-email.md).
   */
  readonly email: Email;
  /** Stores and removes the module's reminders, in the transaction of the change they follow. */
  readonly reminders: ModuleReminders;
  /**
   * Records an event in the family's security audit log, for the few a module's spec names, such
   * as a Parent deleting a Child's location history; inside a transaction, it is part of it.
   */
  readonly audit: Pick<AuditLog, "record">;
  /**
   * Fetches files from addresses members type, such as an outside calendar's link
   * (docs/calendar/decisions/0014-outside-calendars.md), never from inside a network unless an
   * admin listed the host.
   */
  readonly outgoingFetch: OutgoingFetch;
  /** Sends requests to addresses an admin named, such as a webhook's. */
  readonly outgoingRequests: OutgoingRequests;
  /** Seals a module's own secrets, without giving it the instance's secret key. */
  readonly seals: ModuleSeals;
  /** Which connection each of a module's items was added and last changed through. */
  readonly madeThrough: ModuleMadeThrough;
  /** Reads the family's connections, for the module that keeps what they may know. */
  readonly connections: ModuleConnections;
  /** What connections may know of members now, for a module that tells others of it. */
  readonly connectionPlaces: ModuleConnectionPlacesChoice;
  /** Alerts the admins of what the module had to stop. */
  readonly adminAlerts: ModuleAdminAlerts;
  /** Reads the time zones a module's wall-clock dates are in. */
  readonly timeZones: ModuleTimeZones;
  /** Reads the family's members, their roles and their module permissions. */
  readonly members: ModuleMembers;
  /** Whether each module is switched on for the family, read at the moment it is asked. */
  readonly modules: ModuleSwitchStates;
  /** Resolves links to other modules' items, for a module that stores links. */
  readonly links: ModuleLinks;
  /** Posts to the family's shared conversation, for a module that posts there. */
  readonly familyPosts: ModuleFamilyPosts;
  /**
   * Where members reach the instance, such as `https://family.example`, for a link a module gives
   * out to be opened elsewhere, such as the calendar's feed link.
   */
  readonly instanceOrigin: string;
  /**
   * The Location module's map file folder, `<data>/maps/`, left out of backups
   * (docs/location/maps.md#the-map-file). It may not exist yet: whoever writes into it creates it.
   */
  readonly mapsFolder: string;
  /**
   * The one copy of a Protomaps build the map file is cut from instead of Protomaps' own
   * (`LOCATION_MAP_SOURCE`, docs/location/maps.md#the-map-file): the project's or the family's;
   * undefined for Protomaps' newest fitting build.
   */
  readonly mapBuildSource?: string | undefined;
  /** The data volume's free space, which the map file shares with the stored files and backups. */
  readonly diskSpace: ModuleDiskSpace;
  /** The running release's version, which a module's requests to outside services name. */
  readonly release: string;
  /** For what a module does in the background, where no request answers its failure. */
  readonly logger: Logger;
}

/**
 * The data volume the module's own files outside the storage port share with the stored files and
 * the backups, such as Location's map file: what it may still take.
 */
export interface ModuleDiskSpace {
  /** Bytes the server may still write on the data volume. */
  freeBytes(): Promise<number>;
  /**
   * The upload reserve (docs/chat/decisions/0003-file-size-and-free-space-reserve.md), which
   * nothing the module writes may eat into, as uploads stop under it.
   */
  reserveBytes(): number;
  /**
   * The free space alert's check (docs/installation/decisions/0017-free-space-alert.md), run once
   * the module wrote a large file, as after each backup.
   */
  checkFreeSpace(): Promise<void>;
}

/**
 * A module's composition root, exported from its `index.ts`: builds its definition, wiring its
 * services to the platform's ports.
 */
export type ModuleFactory = (platform: ModulePlatform) => ModuleDefinition;

/** Nothing to remove after the commit, for a data handler with no files. */
export const noFilesToRemove: DataRemoved = { filesToRemove: [] };
