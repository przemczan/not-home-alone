# Mobile app spec

NotHomeAlone's native mobile app: an Android app in Kotlin Multiplatform and
Compose Multiplatform, with iOS added later, on the same `/api/v1` as the web
app. The Foundations below set how it is built; the Design sets how it looks
and behaves.

## The app

- It is a client of the API that
  [architecture › The mobile app](../architecture/spec.md#the-mobile-app)
  describes: the same routes, sessions, live updates and uploads as the web
  app, and no mobile-only API.
- It lives in `apps/mobile`, a Gradle build inside the pnpm monorepo
  ([0001](decisions/0001-kmp-project-layout.md)).
- Android comes first, from the Play Store and from F-Droid
  ([0011](decisions/0011-play-and-fdroid-flavors.md)). iOS reuses the same
  shared code later.
- It shows what the web app shows, in the same words and the same look:
  texts and tokens are generated from the web's own sources.

## Foundations

| Part             | Choice                                                                                              | ADR                                                    |
| ---------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Layout           | `apps/mobile`: `shared` (KMP, Compose Multiplatform UI), `api-client`, `androidApp`; `iosApp` later | [0001](decisions/0001-kmp-project-layout.md)           |
| Toolchain        | Kotlin 2.4.x, Compose Multiplatform 1.12.x, AGP 9.5.x, Gradle 9.9.x wrapper, JDK 21                 | [0001](decisions/0001-kmp-project-layout.md)           |
| Checks           | ktlint (kotlinter); `pnpm mobile:check` and `mobile:build`, outside `pnpm lint/test/build`          | [0001](decisions/0001-kmp-project-layout.md)           |
| Components       | our own, on Compose Unstyled 2.11.x and Compose Foundation; no Material, no Composables UI as it is | [0002](decisions/0002-compose-unstyled-components.md)  |
| Design tokens    | `tokens.json` → `tokens.css` and a committed `Tokens.kt`, one script, `tokens:check`                | [0003](decisions/0003-one-token-source.md)             |
| API client       | openapi-generator 7.28.0, `kotlin` + `multiplatform` (Ktor), committed, stale check                 | [0004](decisions/0004-generated-api-client.md)         |
| Errors           | one `ApiProblem` for every problem+json answer                                                      | [0004](decisions/0004-generated-api-client.md)         |
| Live updates     | Ktor WebSocket to `/api/v1/events`, bearer header, replay                                           | [0005](decisions/0005-live-updates-and-uploads.md)     |
| Uploads          | our own tus 1.0.0 client on Ktor, resumable                                                         | [0005](decisions/0005-live-updates-and-uploads.md)     |
| Token store      | `SecureStore`: Keystore key + Tink + DataStore; Keychain later                                      | [0006](decisions/0006-secure-storage-cache-offline.md) |
| Local data       | Room 3: shopping list offline copy and outbox, upload resume state                                  | [0006](decisions/0006-secure-storage-cache-offline.md) |
| Images           | Coil 3 on the app's Ktor client, with the bearer token                                              | [0006](decisions/0006-secure-storage-cache-offline.md) |
| Image viewer     | Telephoto's `zoomable` 0.19.x (Apache-2.0, multiplatform, no Google code) on Foundation's pager     | [chat › On the phone](../chat/spec.md#on-the-phone)    |
| Translations     | `packages/translations` JSON → committed Compose string resources, checked                          | [0007](decisions/0007-translations-on-mobile.md)       |
| Android versions | `minSdk` 26, `compileSdk` and `targetSdk` 37                                                        | [0008](decisions/0008-minimum-android-version.md)      |
| DI               | Koin 4.2.x with its compiler plugin, `verify()` in tests                                            | [0009](decisions/0009-di-and-navigation.md)            |
| Navigation       | Navigation Compose, type-safe routes, one graph per module                                          | [0009](decisions/0009-di-and-navigation.md)            |
| Tests            | kotlin.test, Turbine, Compose UI tests on `jvm()`, Roborazzi                                        | [0010](decisions/0010-testing.md)                      |
| Flavors          | `play` and `fdroid`; Google libraries only in `play`, checked                                       | [0011](decisions/0011-play-and-fdroid-flavors.md)      |
| Identity         | application ID `com.notnullsoft.nothomealone` in both flavors, package `com.nothomealone`           | [0021](decisions/0021-application-id-and-package.md)   |

### At start

- The app reads the saved server address and token. It then calls
  `GET /api/meta`, at start and again when it returns to the foreground
  after an hour or more. With no API version in common, it shows the
  full-screen "Update the app" or "The server needs an update" and goes no
  further. In the Download build, the "Update" of 12.1 and 12.3 opens App
  updates, not a download page
  ([0004](decisions/0004-generated-api-client.md),
  [0018](decisions/0018-version-prompt.md),
  [architecture 0014](../architecture/decisions/0014-telling-old-apps-to-update.md)).
- It then opens the server address screen when no address is saved, the
  sign-in screen when there is an address but no token, and the signed-in app
  otherwise ([0016](decisions/0016-sign-in-from-the-server-address.md)); the
  Play build can also sign in with the phone's Google account
  ([accounts 0026](../accounts-and-access/decisions/0026-phone-google-account-sign-in.md)),
  and both builds with a passkey where the server trusts the app (see
  Passkeys in the app below).
- Signing in gives a bearer token, kept in the `SecureStore`
  ([architecture 0007](../architecture/decisions/0007-mobile-app-authentication.md)).

### Online and offline

- Online, screens show live data: an event on the socket invalidates the
  queries it touches, and they refetch
  ([live-updates 0001](../live-updates/decisions/0001-websocket-with-replay.md)).
- Offline, only the shopping list works, as on the web: its offline copy and
  its outbox ([live-updates 0007](../live-updates/decisions/0007-shopping-list-offline-queue.md)).
- Signing out clears the token, the database, the caches and the images
  ([0006](decisions/0006-secure-storage-cache-offline.md)).

### Push

How push reaches the phone is set in
[notifications 0008](../notifications/decisions/0008-mobile-app-push.md); the
server's side is in
[notifications › The mobile app's push](../notifications/spec.md#the-mobile-apps-push).

- **UnifiedPush in both builds.** The connector
  (`org.unifiedpush.android:connector`, Apache-2.0) registers with the
  server's VAPID key and decrypts each push (RFC 8291); the app has no crypto
  of its own.
- **FCM in the Play build only.** UnifiedPush's embedded FCM distributor
  (`org.unifiedpush.android:embedded-fcm-distributor`, Apache-2.0) is a
  `playImplementation`. It registers with FCM through Play services with the
  server's VAPID key, so there is no Firebase project, no Firebase SDK, no
  `google-services` plugin and no `google-services.json`. The F-Droid build
  doesn't hold it, and `checkFdroidClasspath` stays green
  ([0011](decisions/0011-play-and-fdroid-flavors.md)).
- **Which distributor.** The one the member picked while it is installed, else
  their only or default distributor app (ntfy and the like), else, on the Play
  build with Play services, the embedded one. With none, the F-Droid build
  says in Settings that push needs a distributor such as ntfy, and registers
  when the app next comes to the front with one installed.
- **Registration per session.** At every start while signed in, and after a
  sign-in, the app reads `GET /api/v1/notifications/push`, registers at the
  distributor and PUTs the endpoint and keys when the server holds another
  one. A shared device never registers. Signing out drops the registration at
  the distributor; the server drops its row with the session.
- **Showing a push.** One Android channel per module, named after it (Chat,
  Tasks, …), so a member can mute a module in Android's settings; the switches
  per type stay on the server. A push is shown with
  `notify(tag, 0, …)`, so a newer one about the same item replaces it. With
  Android's permission off, it is dropped quietly.
- **Tapping a push** opens the item with its module's tab root under it and
  marks the notification read. An unknown link, or one into a switched-off
  module, opens the notifications list over Today.
- **Asking.** On Android 13 and newer, one sheet over Today after the first
  sign-in (design 1.7, [0020](decisions/0020-notification-permission-in-context.md)),
  then Android's dialog; "Allow" registers at once. After that, only
  Settings › Notifications asks. The app checks the permission again whenever
  it comes to the front.
- **Settings › Notifications** shows push on this phone: on, with a
  distributor picker when several are installed; off, with "Turn on
  notifications"; turned off in Android settings, with "Open Android
  settings"; no distributor; or not on a shared device (design 5.2).

**Manual delivery check.** CI can't reach FCM or a distributor, so check
delivery by hand before a release:

1. On a phone with Play services and no distributor app, install the Play
   build, sign in to a server reachable from the internet and allow
   notifications. Settings › Notifications shows push on through Google Play
   services, which means the server took the FCM Web Push endpoint on
   `fcm.googleapis.com`, a host on its list.
2. From another member's account, mention the member in chat. The push shows
   in the Chat channel; tapping it opens the room and the count on More drops.
3. Send a second message in the same room: the shown notification is
   replaced, not doubled.
4. Install ntfy, then on the F-Droid build (or in the Play build's distributor
   picker) register through ntfy and repeat steps 2 and 3.
5. Uninstall ntfy on the F-Droid build: Settings says push needs a
   distributor such as ntfy. Sign out: no more pushes reach the phone.

### Sources it shares with the web

| Shared source                               | Generated for the phone                | Check                       |
| ------------------------------------------- | -------------------------------------- | --------------------------- |
| `packages/contracts/openapi.json`           | `apps/mobile/api-client`               | `mobile:check`              |
| `packages/design-system/tokens/tokens.json` | `Tokens.kt` and the Geist fonts        | `tokens:check`, `pnpm test` |
| `packages/translations/locales/`            | `composeResources/values*/strings.xml` | `pnpm test`                 |

## Design

**New and changed screens follow the redesign:** the
[UI guidelines](ui-guidelines.md), drawn in
[design/new-design.html](design/new-design.html) and agreed in
[0027](decisions/0027-one-dock-on-every-screen.md). The rest of this section
describes each screen until it is rebuilt.

Every screen and state, in light and dark, with a note per screen on the
native patterns it uses and the docs it implements:
[design/mobile-app.html](design/mobile-app.html). It opens offline, with the
fonts, icons and logo inline. Screens use the web's brand and tokens, laid out
the Android way ([0012](decisions/0012-native-patterns-on-the-web-brand.md)).

| Area                                                  | Screens                                                                                                                                                                                                  |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Sign-in](design/mobile-app.html#a-signin)            | server address and its errors, Custom Tab, finishing, failed, notification ask ([0016](decisions/0016-sign-in-from-the-server-address.md), [0020](decisions/0020-notification-permission-in-context.md)) |
| [App shell](design/new-design.html)                   | rebuilt: the dock with tabs, the More panel, system and predictive back, few modules ([0027](decisions/0027-one-dock-on-every-screen.md))                                                                |
| [Today](design/new-design.html)                       | rebuilt: Today, adding from its dock, Notifications                                                                                                                                                      |
| [Profile](design/mobile-app.html#a-profile)           | profile, photo from camera or gallery, crop, email states and confirming, sign out with queued changes                                                                                                   |
| [Settings](design/mobile-app.html#a-settings)         | notifications (in the app, push, email), quiet hours, theme, language, sessions, the Family group, about ([0019](decisions/0019-theme-and-language-per-device.md))                                       |
| [Shopping list](design/new-design.html)               | rebuilt: lists, archived lists, one list, an item, options, shopping mode, history and favourites, category order                                                                                        |
| [Chat](design/new-design.html)                        | rebuilt: chats, one chat, message and chat options, attach, search, pins, files, members, a picture, Send to chat, share in                                                                              |
| [Notes](design/new-design.html)                       | rebuilt: notes, folders, archived notes, a note, its editor and options, a new note, checklist, version history, save conflict                                                                           |
| [Tasks](design/mobile-app.html#a-tasks)               | My / All / Completed, a task, new task, approval, points and rewards, comments, "Done!", repeat                                                                                                          |
| [Calendar](design/new-design.html)                    | rebuilt: agenda, month, week, day, an event, new event, options, birthdays, reminders, the phone calendar link                                                                                           |
| [States](design/mobile-app.html#a-states)             | skeleton, empty per module, error, offline, pull to refresh, snackbar, confirm, switched off, not available ([0017](decisions/0017-loading-empty-error-offline.md))                                      |
| [Version prompt](design/mobile-app.html#a-version)    | update the app, the server needs an update, a newer app available ([0018](decisions/0018-version-prompt.md))                                                                                             |
| [Account security](design/mobile-app.html#a-security) | Sign-in methods, authenticator app, recovery codes, passkeys and linked sign-ins, password, Confirm it's you, the hand-offs to the web                                                                   |
| [Admin](design/mobile-app.html#a-admin)               | Members, add a member, invitations, a member (profile, permissions, sign-in, access), remove, Family, Modules                                                                                            |
| [Server admin](design/mobile-app.html#a-server)       | Backups, a failing backup, Updates, update in progress, result, commands where Settings can't install, interrupted                                                                                       |

### Navigation

As the web on a phone ([0013](decisions/0013-navigation.md),
[design-system 0008](../design-system/decisions/0008-phone-navigation.md)):

- **Sign-in** (no tabs): server address → Sign in → Custom Tab →
  Finishing → Today, with the notification ask over it the first time. An
  app or server too old stops at the version prompt. On the Play build, when
  the server reports `googleAccountSignIn`, the screen also offers "Continue
  with Google": Android's account picker signs in without the browser
  ([accounts 0026](../accounts-and-access/decisions/0026-phone-google-account-sign-in.md)).
  It needs an enabled Google provider on the server and a member who linked
  that Google account; a member who needs a second factor is sent to the
  browser sign-in. F-Droid builds have only the browser sign-in. Setup of the
  Google clients is in `apps/mobile/google-sign-in/README.md`.
- **Tabs under the dock:** Today, Shopping, Calendar, Chat, More, on main
  screens only. Each tab keeps its own back stack.
  - **Today** shows the next event, the newest notification, then a section
    per module: Later today, To do and Family. A row opens in its module. A
    section with nothing to show isn't drawn, and one still loading shows
    grey rows. With nothing at all, Today says "Nothing for today". Typing in
    the dock, or its plus, adds an item, event, task, note, message or
    check-in, whichever the member may add. The options hold Notifications
    and Upcoming birthdays.
  - **Shopping** → lists → one list → shopping mode; history and favourites;
    category order. An item, a new list and the options open from the dock
    ([shopping list](../shopping-list/spec.md#on-the-phone)).
  - **Calendar** → the agenda, or month, week or day from the options. An event,
    its comments and a new event open from the dock; birthdays, reminders and
    the phone calendar are pushed ([calendar](../calendar/spec.md#on-the-phone)).
  - **Chat** → the chats → one chat → its search, pins, files and members; a
    picture. A new chat, attaching and every option open from the dock
    ([chat](../chat/spec.md#on-the-phone)).
  - **More** (a panel over the tabs) → the member's row → Profile, with Sign
    out. → Notifications, with how many are new. → Tasks → task sheet → edit;
    New task. → Notes → folder → note → version history. → Location. →
    Rewards. → Members, for a Parent. → Settings.
  - **Location** (from More) → a person → a day's history; Places → a place
    → edit; adding a place, by a search in the dock or a pin. Your location, who
    sees you and the check-in open from the dock over the map
    ([on the phone](../location/spec.md#on-the-phone)). It differs from its
    design in two ways:
    - Nobody is shown as moving: the phones don't send it yet. The "Moving"
      chip, word and order come with
      [Show who is moving on the family map](/tasks/f0390ccf-df13-44f4-888b-d4d2ee45e7aa).
      Until then low batteries come first, then the newest position.
    - A saved place shows its radius only, such as "150 m around", as no
      address is kept for it. Addresses show in the search while adding one,
      and finding in the list of places matches names only.
- **Settings** → Notifications → quiet hours; Theme and Language sheets;
  Sessions; Sign-in methods; About. The Family group shows what the web lets
  the member do: an admin gets Members, Name and time zone, Modules, Backups
  and Updates; a Parent who isn't an admin gets Members only; a Child gets
  none. All of them are native screens.
  - **Members** → a member → Profile, Permissions, Sign-in, Access; Add
    member and Invitations. A `/members/<id>` link opens the member's page
    too. On Sign-in, once a one-time password is set, its sheet shows the
    password this once with "Copy password", so it can be handed over.
  - **Updates** polls the running update every 2 s and keeps the screen on
    until it ends, following the server through its restart.
  - **App updates** (About, the Download build only: the `fdroid` APK
    installed by neither Play nor an F-Droid client) shows the installed
    version and the app's versions on GitHub, newest first, each with its date
    and a "Release notes" link. The newest is chosen when it is newer than the
    installed one, and "Install <version>" downloads it, checks it against the
    release's signed `SHA256SUMS` and hands it to Android's installer. Older
    versions are listed, faded and not choosable: Android can't install them
    over a newer one. "Check for updates" stays the server check, and its
    snackbar's "Update now" opens App updates. Play and F-Droid installs
    update through their stores and don't show the row
    ([0026](decisions/0026-in-app-updates-for-the-github-apk.md)).
  - **More settings on the web** opens the server's Settings in a Custom
    Tab for Files, Email, Sign-in providers and the Audit log.
  - **Writes that still hand off to the web**, each marked by an arrow out
    ([design › Hand-offs](design/mobile-app.html#handoffs)): adding a
    passkey on a server that doesn't trust the app's passkeys, linking a
    sign-in provider, confirming it's you with a linked sign-in, setting up a
    provider, More settings on the web,
    changing the email from Profile, and the server's updates page from the
    version prompt. Every other write on these screens is made in the app;
    one that needs a recent sign-in asks with the shared Confirm it's you
    sheet first.
- **With three modules or fewer** each is a tab. The More tab always shows
  while Settings is available, which is for every member, so a Child with few
  modules still reaches Settings from the tabs. More holds the modules that
  don't fit the tabs. Its dot says that something in it is new.
- **Between screens:** a pushed screen slides in and back out. Changing tabs
  cuts, and so does everything with reduced motion.
- **Back** closes the keyboard, then a panel, sheet or dialog, then a pushed screen;
  on a tab root it goes to Today, and on Today it leaves the app.
- **A push notification** opens its item with the module's root under it.
- **A share from another app** opens a screen over that app to pick the
  conversation and add a message; Send opens the conversation, where the files
  show until they are sent.

### What the admin screens rely on

The account security, admin and server admin screens
([13](design/mobile-app.html#a-security), [14](design/mobile-app.html#a-admin),
[15](design/mobile-app.html#a-server)) need these from the API and the app:

- **The session's second-factor flags.** The app reads
  `secondFactorEnrolmentRequired` and `recoveryCodesRequired` from
  `GET /session`, as the web does, and keeps them on the signed-in member. An
  admin with either acts as a Parent until they add a second step and save
  their recovery codes: Sign-in methods and Settings show the 13.9 banner, and
  the admin rows and actions stay hidden. Every write on Sign-in methods reads
  the session again, so the banner goes away without a reload.
- **Refresh on pull and on return.** Members and invitations have no live
  events, so their screens reload on pull to refresh and each time they come
  back to the front, such as after a Custom Tab closes.
- **Module switches and permissions.** `module-switched` reloads Modules
  and every member's permissions the app holds (`admin/permissions/<id>`),
  as a switch adds a module to each list or drops it. After a switch the app
  loads the enabled modules again at once, so the bar, More and Rewards
  follow without waiting for the event. `permissions-changed` reaches only
  the member whose permissions changed, so a member's Permissions tab doesn't
  follow a change made elsewhere until pull to refresh or coming back to
  the page. The generated
  client's `SetMemberPermissionsRequest` types `permissions` as an enum
  rather than a map, so `admin/data/AdminApi.kt` sends
  `PUT /members/{id}/permissions` by hand.
- **The authenticator app link.** `TotpEnrolment` carries `otpauthUri`, the
  `otpauth://` link the QR code holds, from both the account and the set-up
  link enrolment routes. "Open in authenticator app" opens it.
- **Confirm it's you.** A write the server marks `recentSignIn`
  (`x-recent-sign-in` in `openapi.json`) runs through the shell's
  `RecentSignIn` (`shell/confirm/`): on `recent-sign-in-required` it shows
  the shared sheet (13.6), confirms the password with `POST /session/confirm`,
  which keeps the app's token, and runs the write again. A member with no
  password gets "Continue on the web" (13.7), which opens the same change in a
  Custom Tab. Writes waiting at the same time share one sheet. A wrong
  password or a refused passkey there answers 401 `sign-in-failed`, which
  doesn't sign the app out.
- **Passkeys in the app.** `auth/passkeys/NativePasskeys` is the one place
  that decides between Credential Manager and the browser
  ([0025](decisions/0025-native-passkeys-on-android.md)): only when the
  server's `/api/meta` answers `appPasskeys: true` does it ask the system's
  prompt (`CredentialManagerPasskeyPrompt`, `androidx.credentials` in both
  flavors; the Play build adds Play services' provider for Android 13 and
  older). The member closing the prompt changes nothing; any other failure
  (no provider, asset links not verified, no passkey on hand) hands off to
  the same Custom Tab as before. "Sign in with a passkey" on the sign-in
  screen (1.3) sends `app-sign-in/passkey/options` and `app-sign-in/passkey`
  signed out, and keeps the bearer token it answers as the browser sign-in
  does; when it can't work in the app, the browser sign-in opens by itself
  with a line saying why. "Add passkey" (13.14) sends
  `account/passkeys/options` and `account/passkeys`, then reloads the list;
  "Use a passkey" on Confirm it's you (13.6, 13.7) sends
  `session/confirm/passkey/options` and `session/confirm/passkey`. The
  options and the passkey's answer travel as the WebAuthn JSON, unparsed,
  through `PasskeysApi`, as the generated models name only some of their
  fields.

### Components

Every component is our own composable, themed from `Tokens.kt`, on a Compose
Unstyled primitive or built from Compose Foundation. None uses Material
([0002](decisions/0002-compose-unstyled-components.md),
[compose-unstyled.md](research/compose-unstyled.md#our-components-against-it)).
The design file's [component board](design/mobile-app.html#a-components)
draws them in both themes.

| Component                 | Built on                                  | Note                                                                           |
| ------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------ |
| Button                    | Unstyled `Button`                         | primary, accent, secondary, ghost, danger; 48 dp                               |
| IconButton                | Unstyled `Button`                         | 48 × 48 dp                                                                     |
| Fab                       | Unstyled `Button`                         | one per screen, ink primary, 56 dp                                             |
| Input                     | Unstyled `TextField`                      | with a fixed prefix where needed (`https://`)                                  |
| Field                     | Foundation                                | label, hint and error around a control                                         |
| Switch                    | Unstyled `ToggleSwitch`                   |                                                                                |
| Checkbox                  | Unstyled `Checkbox`                       | square; round for items and tasks; dashed while queued                         |
| Radio                     | Unstyled `RadioGroup`                     |                                                                                |
| SegmentedControl          | Unstyled `RadioGroup`                     | our look; Tasks' My / All / Completed                                          |
| Chip                      | Unstyled `Checkbox` or `RadioGroup`       | filters, categories, members                                                   |
| Badge, Count, Dot         | Foundation                                |                                                                                |
| Avatar                    | Unstyled `Avatar`                         | photo through Coil 3, or initials on the member colour                         |
| AvatarStack               | Foundation                                | over our Avatar                                                                |
| Card                      | Foundation                                |                                                                                |
| ListRow                   | Foundation, tappable on Unstyled `Button` | 56 dp, 72 dp with two lines                                                    |
| Alert                     | Foundation                                | info, success, warning, danger                                                 |
| OfflineBanner             | Foundation                                | under the top bar                                                              |
| Snackbar                  | Foundation                                | our own host and queue, above the dock                                         |
| ProgressBar               | Unstyled `Progress`                       |                                                                                |
| Spinner                   | Unstyled `Progress`                       | indeterminate                                                                  |
| Skeleton                  | Foundation                                |                                                                                |
| TopBar                    | Foundation                                | 56 dp plus the status bar inset                                                |
| BottomSheet               | Unstyled `Drawer`                         | snap points; can be made not dismissable; persistent with stops, no scrim      |
| Dialog                    | Unstyled `Dialog`                         | blocking questions only                                                        |
| Menu                      | Unstyled `DropdownMenu`                   | a top bar's overflow                                                           |
| PullToRefresh             | Foundation                                | nested scroll and our indicator                                                |
| TimeWheel                 | Foundation                                | snapping lazy columns; quiet hours, event and task times                       |
| DateGrid                  | Foundation                                | a week or a month of dates, with event dots                                    |
| TimeGrid                  | Foundation                                | our own week and day grid                                                      |
| ChatMessage               | Foundation                                | replies, reactions, attachments, "Seen by"                                     |
| MentionInput              | Unstyled `TextField`                      | our own mention popup and ranges                                               |
| ImageViewer               | Foundation                                | zoom, pan and swipe; a library is an open question                             |
| NoteEditor                | Foundation                                | our own Markdown editor on `BasicTextField`; its tools are in the dock         |
| Crop                      | Foundation                                | square crop for the profile photo                                              |
| EmptyState                | Foundation                                | icon, line, action                                                             |

### Components of the new design

Every rebuilt screen is made of these, by the [UI guidelines](ui-guidelines.md)
([0027](decisions/0027-one-dock-on-every-screen.md)). The components above that
they replace stay until the last screen has moved. The debug build's catalogue
shows both.

| Component                                    | Built on                          | Note                                                              |
| -------------------------------------------- | --------------------------------- | ----------------------------------------------------------------- |
| ScreenLayout                                 | Foundation                        | header with one status line, the list, the dock                   |
| ScreenTitleField                             | Foundation                        | the title as a field, while writing what the screen shows         |
| Dock                                         | Foundation                        | one row, tabs on main screens, the panel, what floats above       |
| DockFieldRow, DockButtonRow, DockTryAgainRow | Unstyled `TextField` and `Button` | the dock's row in each situation                                  |
| DockToolRow                                  | Unstyled `Button`                 | format tools in the field's place while writing a longer text     |
| DockPanel, questionPanel                     | Foundation                        | options, details, forms and questions; asks before losing changes |
| DockNextStep                                 | Unstyled `Button`                 | floats above the dock; a snackbar takes its place                 |
| ScreenRow, LeadTile, LeadTime                | Foundation                        | 56 dp, 64 dp with two lines; swipe right for the main action      |
| OptionTiles, OptionRow, OptionSwitchRow      | Unstyled `Button`                 | a panel's options                                                 |
| ColourTiles                                  | Foundation                        | a colour to pick, or none, in rows of four or three               |
| SectionTitle, SectionMoreRow                 | Unstyled `Button`                 | folds; shows 5 rows, then "9 more in Produce"                     |
| ChoiceChip, ActiveFilterChip, AddMoreChip    | Foundation                        | in a `ChipRow` that scrolls or a `ChipGroup` that wraps           |
| PlaceChip                                    | Foundation                        | opens a place, such as a folder, with its icon in its colour      |
| PersonChip                                   | Foundation                        | an avatar, a name and where they are; a tap opens the person      |
| RestingPanel                                 | Foundation                        | folded, open or only the map, above the dock on a map's screen    |
| FactRow                                      | Foundation                        | two or three short facts in a panel, stacked at large text        |
| DayStrip                                     | Foundation                        | a week of days to pick from; older ones scroll in                 |
| TimelineRow                                  | Foundation                        | a step of a day, on a line that joins it to the next              |
| Meter                                        | Foundation                        | how far through a set of steps you are                            |
| StepRow, ChoiceRow                           | Unstyled `Button`                 | less and more of an amount; one to pick from a list               |
| LoadingRows, EmptyMessage                    | Foundation                        | with `offlineStatus` and `couldNotLoadStatus` for the status line |

- **A main screen not yet moved** sits in a `DockTabsFrame`: the dock has only
  the tabs, the screen ends above it, and More's panel opens over the screen.
  The frame goes once the last main screen has moved.
- **The look follows the surface.** `ScreenLayout` and `Dock` say what their
  content stands on, which sets the grey fill and the side padding. Switch,
  Checkbox, SegmentedControl and Avatar take their new look there, and keep
  the old one on a screen that hasn't moved.
- **Back closes one layer at a time:** the keyboard, the question about
  unsaved changes, the panel, then the screen. The cross, a swipe down and a
  tap outside close the panel too.
- **While a panel is open,** screen readers find only the dock, and the list
  behind stays where it was.
- **Reduced motion:** the panel and what floats above the dock appear and go
  at once.
- **At large text** a row's value moves under its title, only the active tab
  keeps its label, and a tab's count stops at "9+".

### Sizes

Every control and tappable row is at least 48 × 48 dp. Body text is 16 sp,
and no text is under 14 sp. Text follows the system font scale and is never
capped; rows and bars grow with it. Only an avatar's initials, part of a
picture of fixed size, keep theirs in the new design. Other sizes are the tokens' pixels read
as dp ([0014](decisions/0014-sizes-in-dp-and-sp.md)).

### Sheets and dialogs

- A bottom sheet for actions, pickers, details and forms; a full-height sheet
  for a long form.
- A centred dialog only for a blocking question with few outcomes, such as a
  destructive confirm.
- A sheet that can't be swiped away for a blocking question whose choices each
  need explaining, such as a note's save conflict.
- A full screen for an app-wide stop: the version prompt.
- A snackbar with Undo for a reversible action, never for an error.

The full table is in [0015](decisions/0015-sheets-and-dialogs.md).

### States

Loading shows a skeleton of the screen, never a full-screen spinner. Empty
says what goes here and offers the first action. An error with nothing cached
fills the screen with "Try again"; over cached content the content stays,
with a banner saying when it was loaded. Offline, one banner shows under the
top bar: the shopping list stays editable, the other modules are read-only
from the cache ([0017](decisions/0017-loading-empty-error-offline.md)).
