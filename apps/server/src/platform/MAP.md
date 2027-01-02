# Server platform: module map

Everything in the server that belongs to no one module: the module contract, HTTP, the database, and the services (ports) that modules and Accounts build on.

## Owns

- `modules/`: the contract (`ModuleDefinition`, `ModulePlatform`), `ModuleRegistry`, `ModuleSwitches`, `ModulePermissions`, `ModuleRouteGuard`, links, family posts, member hooks (`MemberRemoval`), connections' actions (`HandledRequests`, `MadeThroughRecord`) and each member's bar (`MemberBars`).
- `http/`: `registerRoutes` and `handle`, `accessRefusal`, the Origin check, rate limits, API version lifecycle, security headers, problems, Range downloads and the built web app.
- `database/`: `openDatabase`, `migrate`, `Transactions`, `copyDatabase` and the platform's own tables in `schema.ts`.
- `events/` and `live-updates/`: `DomainEventBus` inside the server; `EventStream` (the WebSocket), `ReplayBuffer`, the audience filter (`mayReach`) and `RecordedLiveEvents`.
- `notifications/`: `NotificationDelivery`, type registry, `ReminderTimer`, in-app list, `settings/` (per type, quiet hours), `web-push/` (browser and app push) and `email/` (the channel).
- `storage/`: the `FileStorage` port (`LocalDiskFileStorage`), tus uploads in `uploads/` (`TusUploads`, `UploadClaims`), file settings, the files folder move and `FreeSpaceWatch`. `media/` prepares images and video one at a time (`MediaPreparer`).
- `backups/` and `updates/`: `BackupService`, `DailyBackupTimer`, restore; the release and git checks, `HelperUpdateService`, the migration guard. Backups hold the database and stored files, and `secret.key` in archives and after a restore that replaced it; nothing else of the data folder.
- `outgoing-requests/`: `PinnedOutgoingFetch` for addresses members type, `PinnedOutgoingRequests` for services an admin names. Call a new such address through them, not with plain `fetch`; the sign-in providers' calls still do that (`OpenidClientSupport`).
- `ai-provider/` ("Just say it"), `mcp/` (assistants: `AssistantActions`, the `/mcp` endpoint), `email/` (SMTP and layout), `audit/`, `security/` and `search/` (`textMatches`).
- Root files: `loadConfig`, `SealedBox`, the secret key, the instance lock, `HourlyChores`, family name and time zone (`FamilySettings`).

## Talks to

- **Modules**: each exports a `ModuleFactory`, listed in `modules.ts`; the platform reads only the `ModuleDefinition` it returns, and hands it `ModulePlatform`.
- **Composition root**: `buildApp` in `app.ts` wires every service and route; `startServer` in `main.ts` does the lock, files folder, secret key, migrations and start sweep before it.
- **Accounts**: core, not a listed module. It supplies callers, members and recipients (`account-members.ts`, `account-recipients.ts` in `apps/server/src`) and calls `MemberRemoval`.
- **Server commands**: a separate process (`server-commands.ts`) builds its own notifications with an empty `ModuleRegistry`, so it sends only the platform's types. Live screens aren't told.
- **Contracts and translations**: routes, live events and audit events come from `@nothomealone/contracts`; push and email texts from `@nothomealone/translations` (`NotificationTextRenderer`).

## Traps

- A module that stores files must answer `files.owns`, or `GET /api/v1/files/:fileId` serves them to any family member, past the module's own privacy. See `createDownloadHandlers`.
- A module route goes in both the module's `routes` and `routeTable` in contracts. Start-up only refuses a table route nobody serves; one missing from the table is still served, but absent from the OpenAPI file and mobile client (`assertModuleRoutesServed`).
- Publish live events inside `platform.transactions.run`, not `db.transaction`. `Transactions` doesn't see the latter, so the event goes out before the commit, and one a webhook may choose throws (`RecordedLiveEvents`).
- A module factory may keep the ports but not ask them yet: many, such as `members`, `links`, `notifications` and `liveEvents`, lead to things `buildApp` builds after it, so they throw. See the comments on `platform` there.
- An hourly chore's first run comes before the event stream is registered, so a synchronous publish there throws. Location's settling skips that run (`hasStarted`).
- `hourlyChores`, `backgroundWork`, `memberRemoved`, `deleteData`, time zone and profile hooks run while the module is off. A chore that shouldn't act must check, as Calendar's refresh does.
- Inside a transaction, delete files with `recordDeletions`, then `unlinkPending` after the commit. `deleteFile` starts unlinking at once, so a rollback would keep a row whose file is gone.
- A notification type without `itemVisibleTo` reaches every requested member with view on the module, and reminders too. Private items need it (`NotificationDelivery`).
- Migrations run with foreign keys off, for table rebuilds: `ON DELETE` doesn't cascade in them, and a leftover reference fails `foreign_key_check` (`applyMigration`).
- Don't copy with `copyFile` or `cp`: the systemd syscall filter kills the server on their `fchown`. Use `copyFileWhole`; for the database `copyDatabase`, as a network share can't take `VACUUM INTO` (`copy-file-whole.ts`, `copy-database.ts`).
- A new setting with a secret must be added to `secretChanged` in `recordSettingsChange`, or a change of the secret alone isn't audited, as the values show it only as set.
- A data-changing call the mobile app makes with no session yet needs its path in `APP_PATHS` (`request-origin.ts`), or the Origin check answers 403.
- A module records connections' writes itself: its repository calls `platform.madeThrough.of(key)` (`added`, `changed`, `removed`). Nothing else notices a missed write.
- A new notification type's settings label must also resolve in the mobile app: `NotificationTypeLabelsTest` reads the server's TypeScript sources.
- Nothing in the server calls `ModuleDataDeletion` yet (no route or command), so a module's `deleteData` runs only in tests, and a table it misses shows nowhere else.

## Docs

- [Modules spec](../../../../docs/modules/spec.md#the-module-contract): the contract, permissions, links, switching and required modules.
- [Module contract as built](../../../../docs/modules/decisions/0013-module-contract-as-built.md): where the code departs from the spec.
- [Architecture spec](../../../../docs/architecture/spec.md#storage-port): storage port, API lifecycle, outside connections.
- [Database migrations](../../../../docs/architecture/migrations.md): adding one, merging two branches' migrations, and why [a tag that has run never changes](../../../../docs/architecture/migrations.md#a-tag-that-has-run-never-changes).
- [Live updates spec](../../../../docs/live-updates/spec.md#who-gets-an-event): audiences, replay, module events.
- [Notifications spec](../../../../docs/notifications/spec.md#delivery): types, channels, settings, reminders.
- [Integrations spec](../../../../docs/integrations/spec.md#connections): connections; assistants, webhooks and the AI provider are beside it.
- [Updates and backups](../../../../docs/installation/updates-and-backups.md#backups): snapshots and archives, and [restore](../../../../docs/installation/updates-and-backups.md#restore).
