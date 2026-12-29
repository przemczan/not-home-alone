import fastifyCookie from "@fastify/cookie";
import {
  apiVersions as declaredApiVersions,
  appSignInRedirectUris,
  isModuleRoute,
  publisherGoogleServerClientId,
  routeTable,
  trustedAndroidApps,
  type ApiVersion,
  type RouteDefinition,
} from "@nothomealone/contracts";
import { openApiFiles } from "@nothomealone/contracts/openapi-files";
import type { Language } from "@nothomealone/translations";
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { accountMembers } from "./account-members.ts";
import { accountRecipients } from "./account-recipients.ts";
import { deliveredAdminResetAlert } from "./admin-reset-alert.ts";
import { sendHomeOrAwayEndedAlerts } from "./home-or-away-ended-alerts.ts";
import { sendWebhookSwitchedOffAlert } from "./webhook-switched-off-alert.ts";
import { deliveredAssistantConnectedNotice } from "./assistant-connected-notice.ts";
import {
  ASSISTANT_SCOPE,
  createAccountsModule,
  memberIdsOfFamily,
  memberOwnTimeZone,
  protectedResourceMetadataAddress,
  SharpAvatarProcessor,
  type AvatarProcessor,
  type GoogleIdTokenVerifier,
  type PasskeyVerifier,
  type PasswordHasher,
  type SsoProtocol,
} from "./modules/accounts/index.ts";
import { createAiProviderPlatform } from "./platform/ai-provider/index.ts";
import { AuditLog } from "./platform/audit/audit-log.ts";
import { createAuditLogHandlers } from "./platform/audit/audit-log-routes.ts";
import { AuditRetention } from "./platform/audit/audit-retention.ts";
import {
  BackupService,
  createBackupsHandlers,
  DailyBackupTimer,
  type DailyBackupTimerTiming,
} from "./platform/backups/index.ts";
import { HourlyChores } from "./platform/hourly-chores.ts";
import { createSecuritySettingsHandlers } from "./platform/security/security-settings-routes.ts";
import { systemClock, type Clock } from "./platform/clock.ts";
import { SecuritySettings } from "./platform/security/security-settings.ts";
import { instanceOrigin, type Config } from "./platform/config.ts";
import { moduleSeals } from "./platform/modules/module-seals.ts";
import type { Database, Db } from "./platform/database/open.ts";
import type { DomainEventBus } from "./platform/events/domain-event-bus.ts";
import {
  ApiVersionLifecycle,
  registerApiVersionLifecycle,
} from "./platform/http/api-version-lifecycle.ts";
import { registerAssetLinks } from "./platform/http/asset-links.ts";
import { SessionEndedHook } from "./platform/http/caller.ts";
import { frameworkErrorHandler, registerErrorHandler } from "./platform/http/error-handler.ts";
import { registerJsonBodyParser } from "./platform/http/json-body.ts";
import { registerMapAssets } from "./platform/http/map-assets.ts";
import { registerNotFound } from "./platform/http/not-found.ts";
import { createPlatformHandlers, loadOpenApiFile } from "./platform/http/platform-routes.ts";
import { registerRequestContext } from "./platform/http/request-context.ts";
import { registerRequestOriginCheck } from "./platform/http/request-origin.ts";
import {
  registerRoutes,
  RouteRegistrationError,
  type RouteHandlers,
} from "./platform/http/routes.ts";
import { registerSecurityHeaders } from "./platform/http/security-headers.ts";
import { registerStaticWeb } from "./platform/http/static-web.ts";
import {
  registerEventStream,
  type EventStream,
  type LiveUpdatesTiming,
} from "./platform/live-updates/event-stream.ts";
import type { ModuleAccess } from "./platform/live-updates/audience-filter.ts";
import { RecordedLiveEvents } from "./platform/live-updates/recorded-live-events.ts";
import { Transactions } from "./platform/database/transactions.ts";
import type { Logger } from "./platform/logger.ts";
import { AssistantActions } from "./platform/mcp/assistant-actions-runner.ts";
import { createAssistantServer } from "./platform/mcp/assistant-server.ts";
import { registerMcpEndpoint } from "./platform/mcp/mcp-endpoint.ts";
import { Ffmpeg, MediaPreparer, mediaLimit, SharpImages } from "./platform/media/index.ts";
import {
  createNotificationChannels,
  createNotificationsPlatform,
  createWebPushPlatform,
  type NotificationsPlatform,
  type PushSender,
} from "./platform/notifications/index.ts";
import type { OutgoingFetch } from "./platform/outgoing-requests/outgoing-fetch.ts";
import type { OutgoingRequests } from "./platform/outgoing-requests/outgoing-request.ts";
import { PinnedOutgoingFetch } from "./platform/outgoing-requests/pinned-outgoing-fetch.ts";
import { PinnedOutgoingRequests } from "./platform/outgoing-requests/pinned-outgoing-requests.ts";
import {
  systemHostResolver,
  type HostResolver,
} from "./platform/outgoing-requests/public-address.ts";
import { registerApiRateLimit } from "./platform/http/api-rate-limit.ts";
import { RateLimiter, type RateLimitRule } from "./platform/http/rate-limit.ts";
import { createDownloadHandlers } from "./platform/storage/download-handlers.ts";
import { FamilySettings } from "./platform/family-settings.ts";
import { createFamilySettingsHandlers } from "./platform/family-settings-routes.ts";
import { dataPaths } from "./platform/paths.ts";
import { FilesFolders } from "./platform/storage/files-folder.ts";
import type { FilesFolderStart } from "./platform/storage/files-folder-move.ts";
import { createFilesFolderHandlers } from "./platform/storage/files-folder-routes.ts";
import {
  createEmailPlatform,
  createEmailSettingsHandlers,
  type MailSender,
} from "./platform/email/index.ts";
import { FileSettings } from "./platform/storage/file-settings.ts";
import { createFileSettingsHandlers } from "./platform/storage/file-settings-routes.ts";
import type { FileStorage } from "./platform/storage/file-storage.ts";
import { StatfsFreeSpace, type FreeSpace } from "./platform/storage/free-space.ts";
import { FreeSpaceWatch } from "./platform/storage/free-space-watch.ts";
import { UploadRecords } from "./platform/storage/uploads/upload-records.ts";
import {
  createUploadHandlers,
  registerUploadProtocol,
} from "./platform/storage/uploads/upload-routes.ts";
import { UploadClaims } from "./platform/storage/uploads/module-uploads.ts";
import { TusUploads, UPLOAD_CREATION_LIMIT } from "./platform/storage/uploads/tus-uploads.ts";
import {
  createUpdatesHandlers,
  createUpdatesOverviewHandlers,
  GitCheck,
  HelperUpdateService,
  readRunningRelease,
  ReleaseCheck,
  ReleaseCheckTimer,
  type Fetch,
  type GitCheckTiming,
  type UpdateService,
} from "./platform/updates/index.ts";
import {
  createConnectionActionHandlers,
  createMemberBarHandlers,
  createWhoIsHomeHandlers,
  createModulesPlatform,
  HandledRequests,
  MadeThroughRecord,
  MemberBars,
  MemberProfilesChange,
  MemberRemoval,
  MemberTimeZonesChange,
  type ModuleFactory,
  type ModuleConnectionPlaces,
  type ModulePlatform,
  type NamedConnection,
} from "./platform/modules/index.ts";

export const BODY_LIMIT_BYTES = 1024 * 1024;

/** More routes, registered through the same checks as the route table (tests use it). */
export interface ExtraRoutes {
  readonly table: readonly RouteDefinition[];
  readonly handlers: RouteHandlers;
}

export interface AppDependencies {
  readonly logger: Logger;
  readonly db: Database;
  /** The instance's family, which every request belongs to. */
  readonly familyId: string;
  /** The server's release, which `GET /api/meta` answers. */
  readonly release: string;
  /**
   * The release's top folder, with its `ARCH`, `REPOSITORY` and pinned keys; without it, as in
   * tests, updates from Settings are unsupported.
   */
  readonly releaseRoot?: string;
  /** The release's migrations, which the update guard checks the database against. */
  readonly migrationsFolder: string;
  /** Updates from Settings through the helper service by default; tests pass a fake. */
  readonly updates?: UpdateService;
  /** How long git mode's Check now waits for the git check; tests shorten it. */
  readonly gitCheckTiming?: GitCheckTiming;
  /** Reaches GitHub for the release check; tests pass a fake, which reaches nothing. */
  readonly fetch?: Fetch;
  /** A number in [0, 1) for the release check's timing, `Math.random` by default. */
  readonly random?: () => number;
  /** The API versions and their state; the contracts' list by default, tests declare their own. */
  readonly apiVersions?: readonly ApiVersion[];
  readonly events: DomainEventBus;
  /** The storage port, swept before the app is built. */
  readonly files: FileStorage;
  /** The files folder this start settled on (`files-folder-move.ts`); the data folder by default. */
  readonly filesFolder?: FilesFolderStart;
  /**
   * The free space uploads keep the reserve of: the least of the data folder's disk and the files
   * folder's, by default.
   */
  readonly freeSpace?: FreeSpace;
  /**
   * The instance's secret key (docs/installation/decisions/0008-secret-key-in-archives.md), which
   * seals second factors' secrets.
   */
  readonly secretKey: Uint8Array;
  /** The switchable modules, as `src/modules.ts` lists them; tests pass their own. */
  readonly modules: readonly ModuleFactory[];
  /** How often live-updates sockets are pinged and their sessions checked; shorter in tests. */
  readonly liveUpdatesTiming?: LiveUpdatesTiming;
  /** When the daily backup catches up and retries; tests shorten it. */
  readonly dailyBackupTiming?: DailyBackupTimerTiming;
  /** Told when a session ends, such as on sign-out; one of its own when left out. */
  readonly sessionEnded?: SessionEndedHook;
  readonly clock?: Clock;
  /** The limit on every API request, per session or address; 600 a minute by default. */
  readonly apiRateLimit?: RateLimitRule;
  /** argon2id by default; tests may pass a faster one. */
  readonly passwordHasher?: PasswordHasher;
  /**
   * sharp, in the server's one media slot, by default; tests may pass one that pretends a photo is
   * larger.
   */
  readonly avatarProcessor?: AvatarProcessor;
  /**
   * OpenID Connect and GitHub's OAuth 2 for SSO sign-ins: openid-client's in the server, a fake in
   * tests, which reach no provider.
   */
  readonly ssoProtocol: SsoProtocol;
  /**
   * Checks a phone Google account's ID token: jose's on Google's published keys in the server, a
   * fake in tests, which reach no Google.
   */
  readonly googleIdTokenVerifier: GoogleIdTokenVerifier;
  /**
   * The publisher's Google Web client that phone Google account ID tokens are for: the contracts'
   * `publisherGoogleServerClientId` by default, which must match the app's build; tests pass a test
   * client to turn the sign-in on.
   */
  readonly googleServerClientId?: string;
  /**
   * WebAuthn for passkeys: @simplewebauthn/server's for the instance's origin by default; tests
   * pass a fake, as they have no authenticator.
   */
  readonly passkeyVerifier?: PasskeyVerifier;
  /**
   * The app links the native app's sign-in codes may be sent to: the contracts'
   * `appSignInRedirectUris` by default, which must match the link the app is built with; tests pass
   * a test link.
   */
  readonly allowedAppRedirectUris?: readonly string[];
  /** web-push's, reaching the push services, by default; tests pass a fake, which reaches none. */
  readonly pushSender?: PushSender;
  /** SMTP through the mail server set in Settings › Email by default; tests pass a fake. */
  readonly mailSender?: MailSender;
  /**
   * Resolves the mobile app's push endpoints to check their addresses: the system's by default;
   * tests pass a fake, which reaches no DNS server.
   */
  readonly pushResolver?: HostResolver;
  /**
   * Fetches files from addresses members type: from public addresses and the home network hosts the
   * config lists by default; tests pass a fake, which reaches nothing.
   */
  readonly outgoingFetch?: OutgoingFetch;
  /** Sends requests to services an admin named; the real one when left out. */
  readonly outgoingRequests?: OutgoingRequests;
  /** The built web app's folder; without it, the server answers the API alone. */
  readonly webRoot?: string;
  readonly extraRoutes?: ExtraRoutes;
}

/** The composition root: the Fastify app with every route and its security baseline. It doesn't listen. */
export async function buildApp(config: Config, deps: AppDependencies): Promise<FastifyInstance> {
  // Widened: Fastify typed with pino's own Logger is a different FastifyInstance type than the
  // one every plugin and helper takes.
  const loggerInstance: FastifyBaseLogger = deps.logger;
  const app = Fastify({
    loggerInstance,
    bodyLimit: BODY_LIMIT_BYTES,
    return503OnClosing: true,
    frameworkErrors: frameworkErrorHandler,
    // The app listens on loopback behind the admin's proxy, the only one it trusts for the
    // client's address (docs/installation/decisions/0010-outside-access.md).
    trustProxy: "loopback",
    // No limit on a whole request: an upload's chunk from a phone on a slow network takes long.
    requestTimeout: 0,
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  // Only JSON bodies parse; any other media type is a 415.
  app.removeContentTypeParser("text/plain");
  registerJsonBodyParser(app);
  registerErrorHandler(app);

  // The modules are built below; the policy asks them only for an answer, once serving.
  await registerSecurityHeaders(app, {
    extraOrigins: () =>
      modules.registry
        .all()
        .filter((module) => module.contentSecurityOrigins !== undefined)
        .filter((module) => modules.switches.isOn(module.key))
        .flatMap((module) => module.contentSecurityOrigins?.() ?? []),
  });
  const apiVersions = deps.apiVersions ?? declaredApiVersions;
  const apiVersionLifecycle = new ApiVersionLifecycle(apiVersions);
  registerApiVersionLifecycle(app, apiVersionLifecycle);
  await app.register(fastifyCookie);
  const clock = deps.clock ?? systemClock;
  const origin = instanceOrigin(config);
  const androidAppsTrusted = trustedAndroidApps({ production: config.production });
  const sessionEnded = deps.sessionEnded ?? new SessionEndedHook();
  const auditLog = new AuditLog({ db: deps.db.db, familyId: deps.familyId, clock });
  const securitySettings = new SecuritySettings({ db: deps.db.db, familyId: deps.familyId, clock });
  const familySettings = new FamilySettings({ db: deps.db.db, familyId: deps.familyId });
  // The stream and the notifications need the modules' definitions, and the modules their ports:
  // each port forwards to them, which is safe as modules publish and notify only once the app
  // serves.
  let eventStream: EventStream | undefined;
  let notifications: NotificationsPlatform | undefined;
  const startedNotifications = (): NotificationsPlatform => {
    if (notifications === undefined) throw new Error("Notifications were used before start");
    return notifications;
  };
  // One slot for every image and video, avatars included: no two media jobs ever run together.
  const mediaSlot = mediaLimit();
  const images = new SharpImages();
  const media = new MediaPreparer({
    limit: mediaSlot,
    images,
    // Checked once here; without it, video and HEIC are shared as plain files.
    ffmpeg: await Ffmpeg.find({ folder: config.ffmpegDir, logger: deps.logger }),
    workFolder: dataPaths(config.dataDir).mediaWork,
    logger: deps.logger,
  });
  const email = createEmailPlatform({
    db: deps.db.db,
    familyId: deps.familyId,
    clock,
    secretKey: deps.secretKey,
    origin,
    familyName: () => familySettings.current().name,
    defaultLanguage: config.defaultLanguage,
    logger: deps.logger,
    ...(deps.mailSender === undefined ? {} : { sender: deps.mailSender }),
  });
  const familyTimeZoneIn = (tx: Db): string =>
    new FamilySettings({ db: tx, familyId: deps.familyId }).current().timeZone;
  const madeThrough = new MadeThroughRecord({
    db: deps.db.db,
    familyId: deps.familyId,
    // Accounts is built below; an item is read only once serving.
    connections: (connectionIds) => accounts.connectionsById(deps.familyId, connectionIds),
  });
  const outgoingFetch =
    deps.outgoingFetch ??
    new PinnedOutgoingFetch({
      homeNetworkHosts: config.calendarHomeNetworkHosts,
      resolver: systemHostResolver,
    });
  const outgoingRequests =
    deps.outgoingRequests ?? new PinnedOutgoingRequests({ resolver: systemHostResolver });
  const transactions = new Transactions(deps.db.sqlite);
  // At most one module keeps what connections may know of members; asked only once serving.
  const connectionPlaces = (): ModuleConnectionPlaces | undefined =>
    modules.registry.all().find((module) => module.connectionPlaces)?.connectionPlaces;
  const connectionMayKnow = (connection: NamedConnection): void => {
    connectionPlaces()
      ?.connectionMayKnow(deps.familyId, connection)
      .catch((error: unknown) => {
        deps.logger.error(
          { err: error, connectionId: connection.id },
          "The notice that a connection may know which places members are at couldn't be sent",
        );
      });
  };
  const platform: ModulePlatform = {
    database: deps.db,
    clock,
    transactions,
    files: deps.files,
    // Beside TusUploads below: the uploads it finishes are what modules claim.
    uploads: new UploadClaims(clock),
    media,
    liveEvents: new RecordedLiveEvents({
      transactions,
      webhooks: () => modules.registry.webhooks(),
      stream: () => {
        if (eventStream === undefined) throw new Error("A live event was published before start");
        return eventStream;
      },
    }),
    notifications: {
      // Not async: an undeclared type or a bad link throws at the call, as delivery does.
      notify: (request) => startedNotifications().modulePort.notify(request),
      withdraw: (withdrawal) => {
        startedNotifications().modulePort.withdraw(withdrawal);
      },
      markRead: (reading) => {
        startedNotifications().modulePort.markRead(reading);
      },
    },
    // Web push is built below; a module pushes only once serving.
    appPush: { send: (request) => webPush.appPush.send(request) },
    email: { sender: email.sender, layout: email.layout },
    audit: auditLog,
    reminders: {
      replaceForItem: (tx, replacement) => {
        startedNotifications().reminders.replaceForItem(tx, replacement);
      },
      removeForItem: (tx, scope) => {
        startedNotifications().reminders.removeForItem(tx, scope);
      },
    },
    outgoingFetch,
    outgoingRequests,
    seals: moduleSeals(deps.secretKey),
    timeZones: {
      family: familyTimeZoneIn,
      ofMember: (tx, memberId) =>
        memberOwnTimeZone(tx, deps.familyId, memberId) ?? familyTimeZoneIn(tx),
    },
    madeThrough,
    // As the record's: accounts is built below, and a module asks only once serving.
    connections: {
      thatMayKnowWhoIsHome: () => [
        ...accounts.connectionsThatMayKnowWhoIsHome(deps.familyId),
        ...(modules.registry.webhooks()?.thatMayKnowWhoIsHome() ?? []),
      ],
    },
    connectionPlaces: {
      mayKnowOf: (memberId, placeId) => connectionPlaces()?.mayKnowOf(memberId, placeId) ?? false,
      connectionMayKnow,
    },
    adminAlerts: {
      webhookSwitchedOff: (webhook) => {
        void sendWebhookSwitchedOffAlert(startedNotifications().delivery, deps.logger, webhook);
      },
      homeOrAwayEnded: () =>
        sendHomeOrAwayEndedAlerts(startedNotifications().delivery, {
          mayAnyConnectionKnow: accounts.connectionsThatMayKnowWhoIsHome(deps.familyId).length > 0,
          webhooksToSetUpAgain: modules.registry.webhooks()?.toSetUpAgain() ?? [],
        }),
    },
    // Accounts are built below; a module asks only once serving.
    appSessions: { liveOf: (memberId) => accounts.ownAppSessionIds(deps.familyId, memberId) },
    // Accounts and the module permissions are built below; modules read members only once serving.
    members: accountMembers(
      () => accounts.listMembers,
      () => modules.permissions,
      deps.familyId,
      config.defaultLanguage,
    ),
    instanceOrigin: origin,
    mapsFolder: dataPaths(config.dataDir).maps,
    mapBuildSource: config.locationMapSource,
    // The file settings and the free space watch are built below; asked only once serving.
    diskSpace: {
      freeBytes: () => freeSpace.availableBytes(),
      reserveBytes: () => fileSettings.current().freeSpaceReserveBytes,
      checkFreeSpace: () => freeSpaceWatch.check(),
    },
    release: deps.release,
    logger: deps.logger,
    // The switches are built below, from the modules; a module asks only once serving.
    modules: { isOn: (moduleKey) => modules.switches.isOn(moduleKey) },
    // As the switches: built below, and asked only once serving.
    links: { resolve: (member, link) => modules.links.resolve(member, link) },
    // As the links: the module that takes family posts is among those built below.
    familyPosts: {
      refusal: (member) => modules.familyPosts.refusal(member),
      post: (post) => modules.familyPosts.post(post),
    },
  };
  const modules = createModulesPlatform({
    modules: deps.modules.map((createModule) => createModule(platform)),
    db: deps.db.db,
    familyId: deps.familyId,
    events: deps.events,
    clock,
    auditLog,
  });
  const moduleAccess: ModuleAccess = {
    isOn: (moduleKey) => modules.switches.isOn(moduleKey),
    permissionFor: (member, moduleKey) => modules.permissions.permissionFor(member, moduleKey),
  };
  // Accounts is built below; the members are read only at delivery or a request.
  const recipients = accountRecipients(
    () => accounts.listMembers,
    deps.familyId,
    config.defaultLanguage,
    () => familySettings.current().timeZone,
  );
  const languageOf = (memberId: string): Language =>
    recipients.find([memberId])[0]?.language ?? config.defaultLanguage;
  const webPush = createWebPushPlatform({
    db: deps.db.db,
    familyId: deps.familyId,
    clock,
    secretKey: deps.secretKey,
    origin,
    defaultLanguage: config.defaultLanguage,
    sessionEnded,
    // Accounts is built below; the sweep runs only once the app is built.
    activeSessionIds: { list: () => accounts.sessionIds(deps.familyId) },
    recipients,
    ...(deps.pushSender === undefined ? {} : { sender: deps.pushSender }),
    ...(deps.pushResolver === undefined ? {} : { resolver: deps.pushResolver }),
    logger: deps.logger,
  });
  notifications = createNotificationsPlatform({
    db: deps.db.db,
    familyId: deps.familyId,
    clock,
    registry: modules.registry,
    moduleAccess,
    // The stream is built once the app has its hooks; it runs only at delivery.
    recipients,
    publishChanged: (memberIds) => {
      if (eventStream === undefined) throw new Error("A live event was published before start");
      eventStream.publishPlatform(
        { type: "notifications-changed" },
        { kind: "members", memberIds },
      );
    },
    logger: deps.logger,
    channels: createNotificationChannels({
      db: deps.db.db,
      familyId: deps.familyId,
      clock,
      webPush,
      email: { sender: email.sender, layout: email.layout },
      defaultLanguage: config.defaultLanguage,
      logger: deps.logger,
    }),
  });
  const memberTimeZonesChange = new MemberTimeZonesChange({
    registry: modules.registry,
    db: deps.db.db,
  });
  const memberProfilesChange = new MemberProfilesChange({
    registry: modules.registry,
    db: deps.db.db,
  });
  const memberBars = new MemberBars({
    db: deps.db.db,
    familyId: deps.familyId,
    clock,
    // The stream is built once the app has its hooks; a bar changes only once it serves.
    publishChanged: (memberId) => {
      if (eventStream === undefined) throw new Error("A live event was published before start");
      eventStream.publishPlatform(
        { type: "bar-changed" },
        { kind: "members", memberIds: [memberId] },
      );
    },
  });
  const accounts = createAccountsModule({
    database: deps.db,
    release: deps.release,
    clock,
    origin,
    sessionEnded,
    // The stream is built once the app has its hooks; members change only once it serves.
    membersChanged: {
      membersChanged: () => {
        if (eventStream === undefined) throw new Error("A live event was published before start");
        eventStream.publishPlatform({ type: "members-changed" }, { kind: "everyone" });
      },
    },
    audit: auditLog,
    securitySettings,
    familyProfile: familySettings,
    files: deps.files,
    modulePermissions: modules.permissions,
    memberTimeZones: memberTimeZonesChange,
    memberProfiles: memberProfilesChange,
    memberData: new MemberRemoval({
      registry: modules.registry,
      db: deps.db.db,
      files: deps.files,
      permissions: modules.permissions,
      bars: memberBars,
      notifications,
      logger: deps.logger,
    }),
    adminResetAlert: deliveredAdminResetAlert(notifications.delivery, deps.logger),
    secretKey: deps.secretKey,
    ssoProtocol: deps.ssoProtocol,
    // A local test provider listens on loopback without TLS; never in production.
    allowLoopbackSsoIssuer: !config.production,
    adminsNeedSecondFactor: !config.demoMode,
    ...(deps.passwordHasher === undefined ? {} : { passwordHasher: deps.passwordHasher }),
    avatarProcessor: deps.avatarProcessor ?? new SharpAvatarProcessor(mediaSlot, images),
    ...(deps.passkeyVerifier === undefined ? {} : { passkeyVerifier: deps.passkeyVerifier }),
    trustedAndroidApps: androidAppsTrusted,
    allowedAppRedirectUris: deps.allowedAppRedirectUris ?? appSignInRedirectUris,
    googleIdTokenVerifier: deps.googleIdTokenVerifier,
    googleServerClientId: deps.googleServerClientId ?? publisherGoogleServerClientId,
    email: { platform: email, defaultLanguage: config.defaultLanguage },
    assistants: {
      access: moduleAccess,
      outgoingFetch,
      connected: deliveredAssistantConnectedNotice(notifications.delivery, deps.logger),
    },
    connectionPlaces: {
      connectionMayKnow: (_familyId, connection) => {
        connectionMayKnow(connection);
      },
    },
  });
  const fileSettings = new FileSettings({ db: deps.db.db, familyId: deps.familyId, clock });
  const filesFolder = deps.filesFolder ?? { filesRoot: config.dataDir, problem: null };
  const paths = dataPaths(config.dataDir, filesFolder.filesRoot);
  const freeSpace = deps.freeSpace ?? new StatfsFreeSpace([config.dataDir, paths.filesRoot]);
  const freeSpaceWatch = new FreeSpaceWatch({
    db: deps.db.db,
    familyId: deps.familyId,
    freeSpace,
    fileSettings,
    delivery: notifications.delivery,
    clock,
    logger: deps.logger,
  });
  const handledRequests = new HandledRequests({ db: deps.db.db, familyId: deps.familyId, clock });
  const hourlyChores = new HourlyChores({
    chores: [
      new AuditRetention({
        auditLog,
        retentionDays: () => securitySettings.current().auditRetentionDays,
        logger: deps.logger,
      }),
      {
        name: "ended sessions",
        run: () => {
          const removed = accounts.removeEndedSessions.execute(deps.familyId);
          if (removed > 0) deps.logger.info({ removed }, "Removed sessions that ended");
        },
      },
      {
        name: "expired sign-in challenges",
        run: () => {
          accounts.signInChallenges.removeExpired(deps.familyId);
        },
      },
      {
        name: "expired passkey challenges",
        run: () => {
          accounts.passkeyCeremonies.removeExpired(deps.familyId);
        },
      },
      {
        name: "old notifications",
        run: () => {
          const removed = startedNotifications().pruneOld();
          if (removed > 0) deps.logger.info({ removed }, "Removed old notifications");
        },
      },
      {
        name: "ended SSO flows, Google sign-in nonces and email confirmation links",
        run: () => {
          accounts.removeEndedSsoFlows.execute(deps.familyId);
          accounts.removeEndedGoogleSignInNonces.execute(deps.familyId);
          accounts.removeEndedEmailConfirmations.execute(deps.familyId);
        },
      },
      {
        name: "ended assistants",
        run: () => {
          const ended = accounts.removeEndedAssistants.execute(deps.familyId);
          if (ended > 0) deps.logger.info({ ended }, "Ended assistants left unused");
        },
      },
      {
        name: "connections' handled requests",
        run: () => {
          handledRequests.removeOld();
        },
      },
      webPush.orphansChore,
      { name: "free space", run: () => freeSpaceWatch.check() },
      // Unlinks held back by a backup the `backup` command took, which can't tell this process.
      { name: "pending file unlinks", run: () => deps.files.unlinkPending() },
      ...modules.registry.all().flatMap((module) => module.hourlyChores ?? []),
    ],
    logger: deps.logger,
  });
  hourlyChores.start();
  // Each asks the other at call time: a backup target must be off the files folders, and they off it.
  const filesFolders: FilesFolders = new FilesFolders({
    dataFolder: config.dataDir,
    stateFile: paths.filesFolderState,
    installMethod: config.installMethod,
    backupTarget: () => backups.currentTarget(),
    startProblem: filesFolder.problem,
  });
  const backups: BackupService = new BackupService({
    database: deps.db,
    files: deps.files,
    paths,
    dataFolder: config.dataDir,
    filesFolders: () => filesFolders.folders(),
    secretKey: deps.secretKey,
    release: deps.release,
    freeSpaceWatch,
    delivery: notifications.delivery,
    clock,
    logger: deps.logger,
    holder: "server",
  });
  const dailyBackupTimer = new DailyBackupTimer({
    backups,
    timeZone: () => familySettings.current().timeZone,
    clock,
    logger: deps.logger,
    ...(deps.dailyBackupTiming === undefined ? {} : { timing: deps.dailyBackupTiming }),
  });
  dailyBackupTimer.start();
  const updates =
    deps.updates ??
    new HelperUpdateService({
      db: deps.db.db,
      sqlite: deps.db.sqlite,
      migrationsFolder: deps.migrationsFolder,
      auditLog,
      release: readRunningRelease({
        releaseRoot: deps.releaseRoot,
        release: deps.release,
        gitMode: config.updateSource.kind === "git",
      }),
      updateCheck: config.updateCheck,
      updateSource: config.updateSource,
      clock,
      logger: deps.logger,
    });
  updates.start();
  const updateSource = updates.source();
  const gitSource = updates.gitSource();
  const gitCheck =
    updateSource.kind === "git" && gitSource !== null
      ? new GitCheck({
          source: gitSource,
          repository: updateSource.repository,
          allowedBranches: updateSource.allowedBranches,
          enabled: config.updateCheck,
          logger: deps.logger,
          ...(deps.gitCheckTiming === undefined ? {} : { timing: deps.gitCheckTiming }),
        })
      : null;
  const releaseCheck = new ReleaseCheck({
    db: deps.db.db,
    familyId: deps.familyId,
    // A build run from the repository has no REPOSITORY file; UPDATE_CHECK_REPOSITORY names one.
    repository: updates.runningRelease().repository ?? config.updateCheckRepository ?? null,
    // In git mode nothing asks GitHub: the git check looks for the branch's latest commit instead.
    enabled: config.updateCheck && gitCheck === null,
    clock,
    logger: deps.logger,
    apiOrigin: config.updateCheckApiOrigin,
    ...(deps.fetch === undefined ? {} : { fetch: deps.fetch }),
  });
  const releaseCheckTimer = new ReleaseCheckTimer({
    check: gitCheck ?? releaseCheck,
    clock,
    logger: deps.logger,
    ...(deps.random === undefined ? {} : { random: deps.random }),
  });
  // It sets no timer while the check is off or there is no repository to ask about.
  releaseCheckTimer.start();
  const backgroundWork = modules.registry
    .all()
    .flatMap(({ backgroundWork: work }) => (work === undefined ? [] : [work]));
  app.addHook("onClose", async () => {
    hourlyChores.stop();
    // Before the caller closes the file storage and the database, which a running backup uses.
    await dailyBackupTimer.stop();
    await gitCheck?.stop();
    await releaseCheckTimer.stop();
    await updates.stop();
    await startedNotifications().reminderTimer.stop();
    await Promise.all(backgroundWork.map((work) => work.stop()));
  });
  registerRequestOriginCheck(app, { origin });
  registerRequestContext(app, { familyId: deps.familyId, callers: accounts.callers });
  const countRequest = registerApiRateLimit(app, {
    clock,
    ...(deps.apiRateLimit === undefined ? {} : { rule: deps.apiRateLimit }),
  });

  eventStream = registerEventStream(app, {
    familyId: deps.familyId,
    origin,
    callers: accounts.callers,
    sessionEnded,
    modules: {
      ...moduleAccess,
      mayKnowOf: (moduleKey, memberId, placeId) =>
        modules.registry.get(moduleKey)?.connectionPlaces?.mayKnowOf(memberId, placeId) ?? false,
    },
    eventTypes: modules.registry
      .all()
      .flatMap((module) =>
        module.eventTypes.map((definition) => ({ moduleKey: module.key, definition })),
      ),
    events: deps.events,
    clock,
    apiVersionLifecycle,
    ...deps.liveUpdatesTiming,
  });
  // Only once the stream is registered: a reminder already due fires at once, and its delivery
  // tells the recipients' screens through it.
  void notifications.reminderTimer.start();
  for (const work of backgroundWork) work.start();

  const uploads = new TusUploads({
    files: deps.files,
    records: new UploadRecords(deps.db.db, deps.familyId),
    settings: fileSettings,
    freeSpace,
    freeSpaceWatch,
    clock,
    creationLimiter: new RateLimiter([UPLOAD_CREATION_LIMIT], clock),
    familyId: deps.familyId,
    logger: deps.logger,
  });
  // The start sweep emptied files-incoming/, so no unfinished upload can go on.
  uploads.forgetUnfinished();
  registerUploadProtocol(app, uploads, deps.logger);

  registerRoutes(
    app,
    [...routeTable.filter((route) => !isModuleRoute(route)), ...modules.routes],
    {
      ...createPlatformHandlers({
        config,
        release: deps.release,
        apiVersions,
        openApiFile: await loadOpenApiFile(openApiFiles.v1),
        appPasskeys: new URL(origin).protocol === "https:",
      }),
      ...accounts.handlers,
      ...modules.handlers,
      ...createMemberBarHandlers({ bars: memberBars, registry: modules.registry }),
      ...createWhoIsHomeHandlers(connectionPlaces()),
      ...createConnectionActionHandlers({
        transactions,
        clock,
        delivery: notifications.delivery,
        members: platform.members,
        switches: modules.switches,
        connectionNamed: (connectionId) =>
          accounts.connectionsById(deps.familyId, [connectionId]).get(connectionId),
        madeThrough,
        handledRequests,
        // At most one module takes tasks from connections.
        connectionTasks: modules.registry.all().find((module) => module.connectionTasks)
          ?.connectionTasks,
      }),
      ...createFileSettingsHandlers({
        fileSettings,
        freeSpace,
        auditLog,
        registry: modules.registry,
        db: deps.db.db,
      }),
      ...createFilesFolderHandlers({ filesFolders, auditLog }),
      ...createEmailSettingsHandlers({
        emailSettings: email.settings,
        sender: email.sender,
        layout: email.layout,
        languageOf,
        auditLog,
        clock,
      }),
      ...createAiProviderPlatform({
        db: deps.db.db,
        familyId: deps.familyId,
        clock,
        secretKey: deps.secretKey,
        requests: outgoingRequests,
        moduleAccess,
        members: platform.members,
        languageOf,
        timeZoneOf: (memberId) => platform.timeZones.ofMember(deps.db.db, memberId),
        familyTimeZone: () => familyTimeZoneIn(deps.db.db),
        delivery: notifications.delivery,
        auditLog,
        logger: deps.logger,
      }),
      ...createBackupsHandlers({
        backups,
        timer: dailyBackupTimer,
        freeSpace,
        fileSettings,
        installMethod: config.installMethod,
        auditLog,
      }),
      ...createUpdatesHandlers(updates, releaseCheck),
      ...createUpdatesOverviewHandlers({
        updates,
        releaseCheck,
        gitCheck,
        installMethod: config.installMethod,
        clock,
      }),
      ...createSecuritySettingsHandlers({ securitySettings, auditLog }),
      ...createFamilySettingsHandlers({
        familySettings,
        auditLog,
        database: deps.db,
        familyTimeZoneChanged: () => {
          memberTimeZonesChange.changed(
            deps.familyId,
            memberIdsOfFamily(deps.db.db, deps.familyId),
          );
        },
      }),
      ...createAuditLogHandlers(auditLog),
      ...notifications.handlers,
      ...webPush.handlers,
      ...createUploadHandlers(uploads),
      ...createDownloadHandlers({ files: deps.files, registry: modules.registry, db: deps.db.db }),
    },
    { clock, moduleGuard: modules.guard },
  );
  assertModuleRoutesServed(modules.routes);
  if (deps.extraRoutes !== undefined) {
    const known = new Set(routeTable.map((route) => route.operationId));
    const clash = deps.extraRoutes.table.filter((route) => known.has(route.operationId));
    if (clash.length > 0) {
      throw new RouteRegistrationError(
        `Extra routes clash with the route table: ${clash.map((route) => route.operationId).join(", ")}`,
      );
    }
    registerRoutes(app, deps.extraRoutes.table, deps.extraRoutes.handlers, { clock });
  }

  await accounts.registerOAuthRoutes(app, countRequest);
  await registerMcpEndpoint(app, {
    origin,
    assistants: accounts.assistants,
    metadataAddress: protectedResourceMetadataAddress(origin),
    scope: ASSISTANT_SCOPE,
    server: createAssistantServer({
      actions: new AssistantActions({
        registry: modules.registry,
        members: platform.members,
        madeThrough,
        handledRequests,
        origin,
        logger: deps.logger,
      }),
      familyTimeZone: () => familyTimeZoneIn(deps.db.db),
      release: deps.release,
      logger: deps.logger,
    }),
    clock,
    countRequest,
  });
  registerAssetLinks(app, androidAppsTrusted);
  await registerMapAssets(app, config.mapAssetsDir);
  if (deps.webRoot !== undefined) await registerStaticWeb(app, deps.webRoot);
  registerNotFound(app, { web: deps.webRoot !== undefined });
  return app;
}

/** Fails closed on a module route of the contract that no registered module answers. */
function assertModuleRoutesServed(served: readonly RouteDefinition[]): void {
  const servedIds = new Set(served.map((route) => route.operationId));
  const unserved = routeTable.filter(
    (route) => isModuleRoute(route) && !servedIds.has(route.operationId),
  );
  if (unserved.length > 0) {
    throw new RouteRegistrationError(
      `Module routes of the route table no registered module answers: ${unserved.map((route) => route.operationId).join(", ")}`,
    );
  }
}
