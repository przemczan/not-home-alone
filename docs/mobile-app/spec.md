# Mobile app spec

NotHomeAlone's native mobile app for Android and iOS, in Kotlin Multiplatform
and Compose Multiplatform, on the same `/api/v1` as the web app. The Foundations below set how it is built; the Design sets how it looks
and behaves.

## The app

- It is a client of the API that
  [architecture › The mobile app](../architecture/spec.md#the-mobile-app)
  describes: the same routes, sessions, live updates and uploads as the web
  app, and no mobile-only API.
- It lives in `apps/mobile`, a Gradle build inside the pnpm monorepo
  ([0001](decisions/0001-kmp-project-layout.md)).
- Android's app comes from the Play Store and from F-Droid
  ([0011](decisions/0011-play-and-fdroid-flavors.md)). The iOS app shares its
  code ([0033](decisions/0033-ios-app.md)) and isn't released yet: what it can
  do is in [iphone-and-ipad.md](iphone-and-ipad.md).
- It shows what the web app shows, in the same words and the same look:
  texts and tokens are generated from the web's own sources.

## Foundations

| Part             | Choice                                                                                              | ADR                                                    |
| ---------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Layout           | `apps/mobile`: `shared` (KMP, Compose Multiplatform UI), `api-client`, `androidApp`, `iosApp`       | [0001](decisions/0001-kmp-project-layout.md)           |
| Toolchain        | Kotlin 2.4.x, Compose Multiplatform 1.12.x, AGP 9.5.x, Gradle 9.9.x wrapper, JDK 21                 | [0001](decisions/0001-kmp-project-layout.md)           |
| Checks           | ktlint (kotlinter); `pnpm mobile:check` and `mobile:build`, outside `pnpm lint/test/build`          | [0001](decisions/0001-kmp-project-layout.md)           |
| Components       | our own, on Compose Unstyled 2.11.x and Compose Foundation; no Material, no Composables UI as it is | [0002](decisions/0002-compose-unstyled-components.md)  |
| Design tokens    | `tokens.json` → `tokens.css` and a committed `Tokens.kt`, one script, `tokens:check`                | [0003](decisions/0003-one-token-source.md)             |
| API client       | openapi-generator 7.28.0, `kotlin` + `multiplatform` (Ktor), committed, stale check                 | [0004](decisions/0004-generated-api-client.md)         |
| Errors           | one `ApiProblem` for every problem+json answer                                                      | [0004](decisions/0004-generated-api-client.md)         |
| Live updates     | Ktor WebSocket to `/api/v1/events`, bearer header, replay                                           | [0005](decisions/0005-live-updates-and-uploads.md)     |
| Uploads          | our own tus 1.0.0 client on Ktor, resumable                                                         | [0005](decisions/0005-live-updates-and-uploads.md)     |
| Token store      | `SecureStore`: Keystore key + Tink + DataStore; Keychain on iOS                                     | [0006](decisions/0006-secure-storage-cache-offline.md) |
| Local data       | Room 3: shopping list offline copy and outbox, upload resume state                                  | [0006](decisions/0006-secure-storage-cache-offline.md) |
| Images           | Coil 3 on the app's Ktor client, with the bearer token                                              | [0006](decisions/0006-secure-storage-cache-offline.md) |
| Image viewer     | Telephoto's `zoomable` 0.19.x (Apache-2.0, multiplatform, no Google code) on Foundation's pager     | [chat › On the phone](../chat/spec.md#on-the-phone)    |
| QR codes         | QRose 1.3.x (MIT, multiplatform, needs only Compose UI), drawn on the phone                         | [0026](decisions/0026-in-app-updates-for-the-github-apk.md) |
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
  full-screen "Update the app" or "Update the server" and goes no
  further. In the Download build, "Update the app" and Today's word of a
  newer app open App updates, not a download page
  ([0004](decisions/0004-generated-api-client.md),
  [0018](decisions/0018-version-prompt.md),
  [architecture 0014](../architecture/decisions/0014-telling-old-apps-to-update.md)).
- It then opens the server address screen when no address is saved, the
  sign-in screen when there is an address but no token, and the signed-in app
  otherwise ([0016](decisions/0016-sign-in-from-the-server-address.md)); the
  Play build can also sign in with the phone's Google account
  ([accounts 0026](../accounts-and-access/decisions/0026-phone-google-account-sign-in.md)),
  and both builds with a passkey where the server trusts the app (see
  Passkeys in the app below). "Open in the app" on the web's join page opens the
  address screen with the address filled in, and the app waits for Continue.
- Signing in gives a bearer token, kept in the `SecureStore`
  ([architecture 0007](../architecture/decisions/0007-mobile-app-authentication.md)).

### App lock

Designed in [0043](decisions/0043-app-lock.md), on Android and on the iPhone.

- A member can lock the app on their phone, in Settings › This phone. It then
  asks for what unlocks the phone: a fingerprint, a face or the screen lock, which
  on an iPhone is Touch ID, Face ID or the passcode.
- It asks each time the app is opened from closed, and after it was away for the
  time the member chose: at once, 1 minute (the default), 5 or 15 minutes. The
  camera or a picker the app opened may take up to 1 minute.
- While locked, what was tapped or shared waits, and unsaved text stays.
  Notifications and location sharing go on. The version prompt shows after
  unlocking.
- The recent apps don't show the app's screens while the lock is on.
- It covers the screens and encrypts nothing. The token is protected as before.

### Online and offline

- Online, screens show live data: an event on the socket invalidates the
  queries it touches, and they refetch
  ([live-updates 0001](../live-updates/decisions/0001-websocket-with-replay.md)).
- Offline, only the shopping list works, as on the web: its offline copy and
  its outbox ([live-updates 0007](../live-updates/decisions/0007-shopping-list-offline-queue.md)).
- Signing out clears the token, the database, the caches and the images
  ([0006](decisions/0006-secure-storage-cache-offline.md)), and switches the app
  lock off ([0043](decisions/0043-app-lock.md)).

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
- **Turned off on this phone.** The switch in Settings › Notifications drops the
  registration at the distributor and on the server, and the phone doesn't
  register again until the member turns push back on. The choice is the phone's,
  so signing out keeps it. Offline, the server hears of it at the next start.
- **Showing a push.** One Android channel per module, named after it (Chat,
  Tasks, …), so a member can mute a module in Android's settings; the switches
  per type stay on the server. A push is shown with
  `notify(tag, 0, …)`, so a newer one about the same item replaces it. With
  Android's permission off, it is dropped quietly.
- **Tapping a push** opens the item with its module's tab root under it and
  marks the notification read. An unknown link, or one into a switched-off
  module, opens the notifications list over Today.
- **Asking.** On Android 13 and newer, one panel over Today after the first
  sign-in ([0020](decisions/0020-notification-permission-in-context.md)),
  then Android's dialog; "Allow" registers at once. After that, only
  Settings › Notifications asks. The app checks the permission again whenever
  it comes to the front.
- **Settings › Notifications** shows push on this phone: its switch, with the
  distributor and a picker when several are installed; off, where a tap turns
  it on; turned off in Android settings, where a tap opens them; no
  distributor; not on a shared device; or not available on iOS yet
  ([0033](decisions/0033-ios-app.md)).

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

The design page is [design/new-design.html](design/new-design.html): a working
phone and every screen with little and a lot of data, in light and dark. It
opens offline. The rules behind it are in the [UI guidelines](ui-guidelines.md),
and [0027](decisions/0027-one-dock-on-every-screen.md) says why: every screen
is a header, a list and one dock with all the actions. The brand and tokens
are the web's, used the Android way
([0012](decisions/0012-native-patterns-on-the-web-brand.md)).

| Area                                                | Screens                                                                                                                                                                                                         |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Sign-in](design/new-design.html#signin)            | server address and its errors, the ways to sign in, finishing step by step, failed ([0016](decisions/0016-sign-in-from-the-server-address.md))                                                                  |
| [App shell](design/new-design.html#layout)          | the dock with tabs, the More panel, system and predictive back, few modules ([0027](decisions/0027-one-dock-on-every-screen.md))                                                                                |
| [Today](design/new-design.html#layout)              | Today, adding from its dock, Notifications                                                                                                                                                                      |
| [Shopping list](design/new-design.html#shopping)    | lists, archived lists, one list, an item, options, history and favourites, category order                                                                                                                       |
| [Calendar](design/new-design.html#calendar)         | agenda, month, week, day, an event, new event, options, birthdays, reminders, outside calendars, the phone calendar link                                                                                        |
| [Chat](design/new-design.html#chat)                 | chats, one chat, message and chat options, attach, search, pins, files, members, a picture, Send to chat, share in; [family polls](../chat/research/polls-android.html)                                         |
| [Location](design/new-design.html#location)         | the family map, a person, a day's history, check-in, your location, places, adding a place                                                                                                                      |
| [Tasks](design/new-design.html#tasks)               | the list, a task, new task, date and repeat, approval, comments, reminders, "Well done"                                                                                                                         |
| [Documents](../documents/design/documents.html)     | the list, finding, a document, a photo, adding and changing one, who sees it, reminders, Renew, an earlier version                                                                                              |
| [Rewards](design/new-design.html#rewards)           | rewards, buying one, a purchase, adding and changing one, points and their history                                                                                                                              |
| [Notes](design/new-design.html#notes)               | notes, folders, archived notes, a note, its editor and options, a new note, checklist, version history, save conflict                                                                                           |
| [Members](design/new-design.html#members)           | Members, add a member, invitations, a member (profile, permissions, sign-in, access), remove, Family with Modules                                                                                               |
| [Settings](design/new-design.html#settings)         | Settings and finding one, notifications, a type, quiet hours, theme, language, about, licences, map data ([0019](decisions/0019-theme-and-language-per-device.md))                                              |
| [Profile](design/new-design.html#settings)          | profile, photo and colour, crop, name, birthday, email, language, time zone, options, sign out                                                                                                                  |
| [Account security](design/new-design.html#settings) | sign-in methods, adding one, a passkey, password, authenticator app, recovery codes, signed-in devices, Confirm it's you                                                                                        |
| [Server admin](design/new-design.html#settings)     | Backups, a failing backup, Server updates, confirm, update in progress, result, commands where Settings can't install, interrupted                                                                              |
| [Version prompt](design/new-design.html#signin)     | update the app, update the server, the day to update by, App updates ([0018](decisions/0018-version-prompt.md))                                                                                                 |
| [App lock](design/app-lock.html)                    | the lock screen and its states, signing out from it, the setting, the recent apps ([0043](decisions/0043-app-lock.md))                                                                                          |
| [States](design/new-design.html#states)             | loading, empty, offline, couldn't load, a question before deleting ([0017](decisions/0017-loading-empty-error-offline.md)); switched off and not open to you are under [Sign-in](design/new-design.html#signin) |

### Navigation

As the web on a phone ([0013](decisions/0013-navigation.md),
[design-system 0008](../design-system/decisions/0008-phone-navigation.md)):

- **Sign-in** (no tabs): server address → Sign in → Custom Tab, or iOS's
  browser sheet ([0039](decisions/0039-sign-in-and-live-updates-on-ios.md)) →
  Finishing → Today, with the notification ask over it the first time. An
  app or server too old stops at the version prompt. On the Play build, when
  the server reports `googleAccountSignIn`, the screen also offers "Continue
  with Google": Android's account picker signs in without the browser
  ([accounts 0026](../accounts-and-access/decisions/0026-phone-google-account-sign-in.md)).
  It needs an enabled Google provider on the server and a member who linked
  that Google account; a member who needs a second factor is sent to the
  browser sign-in. F-Droid builds have only the browser sign-in. Setup of the
  Google clients is in `apps/mobile/google-sign-in/README.md`.
- **Tabs under the dock:** Today, three modules and More, on main screens
  only. The three are the member's own picks, kept on the server, or Shopping,
  Calendar and Chat for one who never chose; the next open module stands in
  for one that is away
  ([0042](decisions/0042-each-member-picks-their-bar.md)). Each tab keeps its
  own back stack.
  - **Today** shows the next event, the newest notification, then a section
    per module: Later today, Documents, To do and Family. Events of outside
    calendars are among the day's events. A row opens in its module. A
    section with nothing to show isn't drawn. On the first load one spinner
    stands for all of them, for at most a second once the modules are known;
    a section that comes later fades in. With nothing at all, Today says
    "Nothing for today". Typing in
    the dock, or its plus, adds an item, event, task, note, message or
    check-in, whichever the member may add. The dock shows its field and plus
    while that isn't known yet, and the wide Notifications button only once it
    is known that the member can add nothing. The options hold Notifications
    and Upcoming birthdays.
    - **"Just say it"** ([what it does](../integrations/ai-provider.md#just-say-it))
      is over the same field, for a family with an AI provider: first for a
      line that reads as a sentence, more than three words or one with a comma,
      where the arrow says it; last for a shorter one, where the arrow adds it.
      The row of what the arrow will do is marked.
      It says who the text is sent to. Reading it, what it suggests, and each
      suggestion's own panel trade places in the dock. Nothing is added before
      "Add 3". A suggestion that needs a choice, such as who "Kasia" is, turns
      the wide button into that choice. Closing any of them puts the sentence
      back in the field, and leaving Today stops the reading. One that failed
      is tried again only when asked.
  - **Shopping** → lists → one list; history and favourites; category
    order. An item, a new list and the options open from the dock
    ([shopping list](../shopping-list/spec.md#on-the-phone)).
  - **Calendar** → the agenda, or month, week or day from the options. An event,
    its comments and a new event open from the dock; birthdays, reminders,
    outside calendars and the phone calendar are pushed. An outside event opens
    from the dock too, and its calendar opens over the list of them
    ([calendar](../calendar/spec.md#on-the-phone)).
  - **Chat** → the chats → one chat → its search, pins, files and members; a
    picture. A new chat, attaching, a new poll and every option open from the
    dock ([chat](../chat/spec.md#on-the-phone)). "Make an event" on a closed
    date poll opens Calendar's new event form in the chat's dock, through
    `ModuleEntry.newEvent`
    ([0031](decisions/0031-new-event-form-through-the-shell.md)).
  - **More** (a panel over the tabs) → the member's row → Profile, with Sign
    out. → Notifications, with how many are new. → Tasks → a task → edit;
    New task. → Notes → folder → note → version history. → Documents → a
    document → an earlier version; the form, who sees it, reminders and Renew
    open from the dock ([documents](../documents/spec.md)). → Location. →
    Rewards. → Members, for a Parent. → Edit bar. → Settings.
  - **Edit bar** (in the same panel, also by holding a tile in More or a tab
    under it) → modules are swapped between More and the bar, or within the
    bar, by dragging, with two taps or from a screen reader's actions. Today,
    More and Members stay. Done saves the bar on the server, so it needs a
    connection; leaving with changes asks first. A member with one module has
    nothing to order, so there is no Edit bar
    ([0042](decisions/0042-each-member-picks-their-bar.md)).
  - **Location** (from More) → a person → a day's history; Places → a place
    → edit; adding a place, by a search in the dock or a pin. Your location, who
    sees you, what connections know
    ([integrations](../integrations/home-assistant.md#places-for-connections)) and the
    check-in open from the dock over the map
    ([on the phone](../location/spec.md#on-the-phone)). Low batteries come
    first, then who is moving, then the newest position; a phone with an older
    app says nothing of moving, and nothing is shown for it
    ([location 0010](../location/decisions/0010-who-is-moving.md)). It differs
    from its design in one way:
    - A saved place shows its radius only, such as "150 m around", as no
      address is kept for it. Addresses show in the search while adding one,
      and finding in the list of places matches names only.
- **What a connection made** ([integrations](../integrations/spec.md#what-an-item-was-made-through)):
  a task, a shopping item and a note have a small mark in their row, a robot
  for an assistant and a plug for Home Assistant. The open one says it in
  words, as an event does; a note says it in its status line, and what it was
  added through in its options too. An older server sends nothing of it, so
  nothing shows.
- **Notifications** shows who sent each, else an icon of what it is about: a plug
  for a message or a task from Home Assistant, a robot for an assistant
  connected. A page the app has no screen for, such as Settings › Integrations,
  opens on the web.
- **Settings**, a main screen in More → the member's row → Profile;
  Notifications → quiet hours; Sign-in methods; Signed-in devices; About →
  App updates, Share the app, Licences and Map data. The Download build shows
  App updates in Settings too. Theme and Language open from the dock,
  and its field finds a setting, also what is inside Profile, and push, quiet
  hours, email and the notification types inside Notifications. The modules'
  own reminders are found on the Notifications screen only. Rows show what the
  server says they are set to once it has loaded. The Family rows
  show what the web lets the member do: an admin gets Members, Family,
  Backups and Server updates; a Parent who isn't an admin gets
  Members only; a Child gets none. All of them are native screens.
  - **Profile** opens each setting from its dock: the photo and colour, the
    name, the birthday, the language and the time zone. What is picked saves at
    once; what is typed has a Save button, as does the birthday. Removing the
    photo asks first. The email is changed on the web, and an
    address waiting to be confirmed gets its link from the app. Signing out
    always asks, and counts the changes not sent yet. A Parent can delete their
    own account from the options, after the shared Confirm it's you panel.
  - **Sign-in methods** lists the member's own by section, each opening from
    the dock to change or remove; one that must stay says why. New recovery
    codes show once, in a panel only its button closes.
  - **Signed-in devices** lists this phone, then the others by last use.
    Signing another one out is done at once; signing out this phone, or
    everywhere, asks first.
  - **Members**, a main screen in More, lists the family and, for an admin, who
    is invited. Back goes to Today, as on every main screen; only when Settings
    opened it does Back go to Settings. Above five members, Parents and
    Children are sections of their own. The dock finds a member and adds one:
    an invitation, or an account the Parent creates. A new link shows once, in
    a panel only its button closes. The member's own row opens Profile.
  - **A member's page** is one list: profile, permissions, sign-in and
    access, each only with what the viewer may do. A Child's can have a module's own
    settings for them too, through
    `ModuleEntry.childSettings`
    ([modules 0019](../modules/decisions/0019-slots-offered-through-the-shell-and-the-platform.md)). A `/members/<id>` link opens
    it too. Changing a permission, the admin role or disabling the account is
    done at once with Undo; removing, unlinking and ending sessions ask first.
    A new one-time password shows this once with "Copy password", so it can be
    handed over.
  - **Family** holds the name, the time zone and the modules' switches; the
    web's `/settings/modules` opens it, and so does finding "Modules" in
    Settings. A switch saves at once. Switching off a module others need asks
    first, naming them.
  - **Backups** lists the copies, how much room is left and what went wrong,
    with "Back up now" in the dock.
  - **Server updates** polls the running update every 2 s and keeps the screen on
    until it ends, following the server through its restart.
  - **App updates** (About, the Download build only: the `fdroid` APK
    installed by neither Play nor an F-Droid client) shows the newest version
    when it is newer than the installed one, how far its download is, and the
    app's versions on GitHub, newest first, five at first. "Install <version>"
    in the dock downloads it, checks it against the release's signed
    `SHA256SUMS` and hands it to Android's installer; the cross stops the
    download, and so does leaving the screen. A tap on a version opens it with
    its release notes and its own Install, or, for an older one, why Android
    can't install it over a newer one. About's "Check for updates" stays the server check, and its
    snackbar's "Update now" opens App updates. Play and F-Droid installs
    update through their stores: the row only names the store, and opens
    nothing
    ([0026](decisions/0026-in-app-updates-for-the-github-apk.md)). On iOS it
    says to build the app again in Xcode
    ([0033](decisions/0033-ios-app.md)).
  - **Share the app** (About) opens a QR code from the dock that another phone
    scans to install the app, with a sentence saying what it opens. The Play
    build's code holds the app's Google Play page, and an install from an
    F-Droid client its F-Droid page. The Download build's holds the direct
    address of the newest stable APK, never a beta, which it asks GitHub for
    once the panel opens; closing the panel stops that. When GitHub gives none
    within 5 s, the code opens the repository's latest release page and the
    panel says to pick the APK there. The iPhone app shares the APK the same
    way, for an Android phone, as no code can install the app on another
    iPhone. The code is made on the phone
    ([0026](decisions/0026-in-app-updates-for-the-github-apk.md)).
  - **More on the web** opens the server's Settings in a Custom
    Tab for Files, Email, Sign-in providers and the Audit log.
  - **Writes that still hand off to the web**, each marked by an arrow out:
    adding a passkey on a server that doesn't trust the app's passkeys, linking a
    sign-in provider, confirming it's you with a linked sign-in, setting up a
    provider, More on the web, changing the email from Profile, and the
    server's updates page from the version prompt. Every other write on these screens is made in the app;
    one that needs a recent sign-in asks with the shared Confirm it's you
    panel first.
- **With three modules or fewer** each is a tab. The More tab always shows
  while Settings is available, which is for every member, so a Child with few
  modules still reaches Settings from the tabs. More holds the modules that
  don't fit the tabs. Its dot says that something in it is new.
- **Between screens:** every change is the same quick fade, for a tab, a pushed
  screen, Back and signing in. With reduced motion screens cut
  ([0034](decisions/0034-calm-motion-and-loading.md)).
- **Back** closes the keyboard, then a panel, then a pushed screen;
  on a tab root it goes to Today. On Android the first Back on Today says
  "Press Back again to exit" and the second leaves the app
  ([0035](decisions/0035-two-backs-leave-the-app.md)); on an iPhone it does
  nothing there.
- **A push notification** opens its item with the module's root under it.
- **A share from another app** (Android) opens a screen over that app to pick the
  conversation and add a message; Send opens the conversation, where the files
  show until they are sent.

### What the admin screens rely on

The account security, member, family and server admin screens
([Members](design/new-design.html#members),
[Settings](design/new-design.html#settings)) need these from the API and the app:

- **The session's second-factor flags.** The app reads
  `secondFactorEnrolmentRequired` and `recoveryCodesRequired` from
  `GET /session`, as the web does, and keeps them on the signed-in member. An
  admin with either acts as a Parent until they add a second step and save
  their recovery codes: Sign-in methods and Settings show it first, and
  the admin rows and actions stay hidden. Every write on Sign-in methods reads
  the session again, so that goes away without a reload.
- **Refresh on pull and on return.** Members and invitations have no live
  events, so their screens reload on pull to refresh and each time they come
  back to the front, such as after a Custom Tab closes.
- **Module switches and permissions.** `module-switched` reloads Family
  and every member's permissions the app holds (`admin/permissions/<id>`),
  as a switch adds a module to each list or drops it. After a switch the app
  loads the enabled modules again at once, so the tabs, More and Rewards
  follow without waiting for the event. `permissions-changed` reaches only
  the member whose permissions changed, so a member's page doesn't
  follow a change made elsewhere until pull to refresh or coming back to
  the page. The generated
  client's `SetMemberPermissionsRequest` types `permissions` as an enum
  rather than a map, so `admin/data/AdminApi.kt` sends
  `PUT /members/{id}/permissions` by hand.
- **The authenticator app link.** `TotpEnrolment` carries `otpauthUri`, the
  `otpauth://` link the QR code holds, from both the account and the set-up
  link enrolment routes. "Open it on this phone" opens it.
- **Confirm it's you.** A write the server marks `recentSignIn`
  (`x-recent-sign-in` in `openapi.json`) runs through the shell's
  `RecentSignIn` (`shell/confirm/`): on `recent-sign-in-required` it shows
  the shared panel, which says what the member is doing, confirms the
  password with `POST /session/confirm`,
  which keeps the app's token, and runs the write again. A member with no
  password gets "Continue on the web", which opens the same change in a
  Custom Tab. Writes waiting at the same time share one panel. A wrong
  password or a refused passkey there answers 401 `sign-in-failed`, which
  doesn't sign the app out.
- **Passkeys in the app.** `auth/passkeys/NativePasskeys` is the one place
  that decides between Credential Manager and the browser
  ([0025](decisions/0025-native-passkeys-on-android.md)): only when the
  server's `/api/meta` answers `appPasskeys: true`, and never on iOS
  ([0039](decisions/0039-sign-in-and-live-updates-on-ios.md)), does it ask
  the system's prompt (`CredentialManagerPasskeyPrompt`, `androidx.credentials` in both
  flavors; the Play build adds Play services' provider for Android 13 and
  older). The member closing the prompt changes nothing; any other failure
  (no provider, asset links not verified, no passkey on hand) hands off to
  the same Custom Tab as before. "Sign in with a passkey" on the sign-in
  screen sends `app-sign-in/passkey/options` and `app-sign-in/passkey`
  signed out, and keeps the bearer token it answers as the browser sign-in
  does; when it can't work in the app, a question in the dock says so and
  opens the browser sign-in. "Make the passkey" sends
  `account/passkeys/options` and `account/passkeys`, then reloads the list;
  "Use a passkey" on Confirm it's you sends
  `session/confirm/passkey/options` and `session/confirm/passkey`. The
  options and the passkey's answer travel as the WebAuthn JSON, unparsed,
  through `PasskeysApi`, as the generated models name only some of their
  fields.

### Components

Every component is our own composable, themed from `Tokens.kt`, on a Compose
Unstyled primitive or built from Compose Foundation. None uses Material
([0002](decisions/0002-compose-unstyled-components.md),
[compose-unstyled.md](research/compose-unstyled.md#our-components-against-it)).
They live in `ui/components`, and the debug build has a catalogue of them. The
guidelines say when to use which: [the dock's rows](ui-guidelines.md#2-the-dock-has-three-places)
and [the controls](ui-guidelines.md#4-options-details-and-forms-open-from-the-dock).

| Component                                                                      | Built on                             | Note                                                                                           |
| ------------------------------------------------------------------------------ | ------------------------------------ | ---------------------------------------------------------------------------------------------- |
| ScreenLayout, ScreenTitleField                                                 | Foundation                           | the header with one status line, the list and the dock; the title as a field                   |
| PictureLayout                                                                  | Foundation                           | the same for a picture that fills the screen, on black                                         |
| Dock, DockTab                                                                  | Foundation, Unstyled `Button`        | one row, the tabs on main screens, the panel, what floats above                                |
| DockFieldRow, DockWritingRow, DockMessageRow                                   | Unstyled `TextField` and `Button`    | the dock's row with a field: to find and add, to write a message, to send something            |
| DockButtonRow, DockTryAgainRow, DockWorkingRow, DockGettingRow                 | Unstyled `Button`                    | the dock's row with nothing to type: the main action, try again, work in progress, loading     |
| DockToolRow                                                                    | Unstyled `Button`                    | format tools in the field's place while writing a longer text                                  |
| DockNextStep                                                                   | Unstyled `Button`                    | floats above the dock; a snackbar takes its place                                              |
| DockPanel, questionPanel, discardPanel                                         | Foundation                           | options, details, forms and questions; asks before losing changes                              |
| PanelOverScreen                                                                | Unstyled `Dialog`                    | a panel in a dock of its own over any screen, such as "Send to chat"                           |
| RestingPanel                                                                   | Foundation, Unstyled `Button`        | folded, open or only the map, above the dock on a map's screen                                 |
| PanelTitle, PanelText, PanelHint, PanelError, PanelLabel                       | Foundation                           | a panel's words                                                                                |
| ScreenText, ScreenHint, BigNumber                                              | Foundation                           | a screen's words between its rows; the one number it is about                                  |
| PanelNameField, PanelTextField, LineField, AddLineRow                          | Unstyled `TextField`                 | a form's name, a longer text, one line such as a password, a line that adds to a list          |
| ValueRow, dateTimePanel, WeekdayPicker, TimeWheel                              | Foundation                           | a form's field that opens a picker, and the pickers                                            |
| QuantityRow, StepRow                                                           | Unstyled `Button` and `TextField`    | less and more of an amount                                                                     |
| ScreenRow, LeadTile, LeadTime                                                  | Foundation                           | a list's row; swipe right for the main action                                                  |
| OptionTiles, OptionRow, OptionSwitchRow                                        | Unstyled `Button` and `ToggleSwitch` | a panel's options                                                                              |
| DetailRow, FactRow                                                             | Foundation                           | one thing known about what a panel shows; two or three short facts                             |
| PickRow, ChoiceRow                                                             | Foundation                           | one or more to pick from a long set; one to pick from a few                                    |
| SettingRow, SettingSwitchRow, SettingsDock                                     | Foundation                           | a setting with its value; the dock that finds one                                              |
| CalloutRow, WarningRow, NoteRow, QuoteRow                                      | Foundation                           | what to know, or what is wrong, before anything else                                           |
| SuggestionRow                                                                  | Unstyled `Button`                    | something suggested to add: change it, leave it out or put it back                             |
| SaidRow, TimelineRow, WorkStepRow                                              | Foundation                           | a comment; a step of a day; a step of the app's own work                                       |
| ReorderableRows, DragHandle                                                    | Foundation                           | rows to put in order                                                                           |
| SwapTiles, SwapPlace                                                           | Foundation                           | tiles and tabs that trade places by dragging or taps, in an edit mode                          |
| SectionTitle, SectionMoreRow, SectionedList                                    | Unstyled `Button`                    | folds; shows 5 rows, then "9 more in Bought"; loads more while scrolling                       |
| ChoiceChip, ActiveFilterChip, AddMoreChip, TryAgainChip, PlaceChip, PersonChip | Foundation                           | in a `ChipRow` that scrolls or a `ChipGroup` that wraps                                        |
| ColourTiles                                                                    | Foundation                           | a colour to pick, or none                                                                      |
| SegmentedControl                                                               | Unstyled `RadioGroup`                | two or three choices                                                                           |
| Switch                                                                         | Unstyled `ToggleSwitch`              | on and off, saved at once                                                                      |
| Checkbox                                                                       | Unstyled `Checkbox`                  | square, or round for items and tasks; dashed while queued                                      |
| Icon, IconButton                                                               | Unstyled `Icon` and `Button`         | Lucide only; 48 × 48 dp                                                                        |
| Badge, Count, Dot                                                              | Foundation                           | a word, a number or a mark on something                                                        |
| Avatar, AvatarStack, FaceRow                                                   | Unstyled `Avatar`                    | a photo through Coil 3, or initials on the member colour; several people                       |
| RowMark, MadeThroughRows                                                       | Foundation                           | the mark at a row's end for what a connection made; its words on the open item                 |
| OutsideMark                                                                    | Foundation                           | an outside calendar, where a face would be: a square outlined in its colour, with the rss icon |
| NextEventCard                                                                  | Unstyled `Button`                    | the next event on Today, the app's only card                                                   |
| ItemLink, ItemLinkNotOpen                                                      | Foundation                           | a link to another module's item, and one the member can't open                                 |
| Thumbnail, pictureGrid, PictureStrip                                           | Foundation, Unstyled `Button`        | a picture in its place; many, three to a row; the ones about to be sent                        |
| DateGrid, DayStrip                                                             | Foundation                           | a week or a month of dates with event dots; a line of days                                     |
| Crop                                                                           | Foundation                           | square crop for the profile photo                                                              |
| QrCode, DrawnQrCode, commandPanel, CodeBox, CopyRow                            | Foundation                           | a code to scan; a command for the server; a text to copy                                       |
| Meter, ProgressRing                                                            | Foundation                           | how far through a set of steps, or a list, you are                                             |
| ProgressBar, Spinner                                                           | Unstyled `Progress`                  | how far work has got; work with no known end                                                   |
| ScreenLoading, PartLoading                                                     | Foundation                           | a spinner in the middle of a screen or a panel, once loading takes over 300 ms                 |
| EmptyMessage, ScreenMessage                                                    | Foundation                           | an icon, a title and a sentence; `offlineStatus` and `couldNotLoadStatus` make the status line |
| PullToRefresh, RefreshableLists                                                | Foundation                           | nested scroll and our own handle                                                               |
| Snackbar                                                                       | Foundation, Unstyled `Button`        | our own host and queue, above the dock                                                         |

Parts that only one module draws live with it: the calendar's `TimeGrid`,
chat's `ChatMessage` and `ImageViewer`, and the notes' `NoteEditor`.
`MentionInput`, with its own mention popup, is in `ui/mentions`.

- **The look follows the surface.** `ScreenLayout` and `Dock` say what their
  content stands on, which sets the grey fill and the side padding.
- **Back closes one layer at a time:** the keyboard, the question about
  unsaved changes, the panel, then the screen. The cross, a swipe down and a
  tap outside close the panel too.
- **While a panel is open,** screen readers find only the dock, and the list
  behind stays where it was.
- **The dock never jumps:** the row or the tabs that a panel replaces trade
  places with it as it rises and sinks.
- **Reduced motion:** the panel and what floats above the dock appear and go
  at once.

### Sizes

Every control and tappable row is at least 48 × 48 dp. Body text is 16 sp,
and no text is under 14 sp. Text follows the system font scale and is never
capped, and rows and the dock grow with it. Only an avatar's initials, part of
a picture of fixed size, keep theirs
([0014](decisions/0014-sizes-in-dp-and-sp.md)). The sizes of rows, the dock and
titles are in the guidelines' [Look](ui-guidelines.md#8-look), and what
changes at large text in [Reach and access](ui-guidelines.md#10-reach-and-access).

### Sheets and dialogs

- **Options, pickers, details, forms and questions** open upwards from the
  dock, in its panel
  ([guidelines](ui-guidelines.md#4-options-details-and-forms-open-from-the-dock)).
- **No centred dialogs,** except Android's own. Before something that can't be
  undone, the dock asks, with the act named on its red button.
- **A panel over another module's screen,** such as "Send to chat" or Confirm
  it's you, has a dock of its own.
- **What shows only once,** such as recovery codes, closes only with its
  button.
- **An app-wide stop** is a full screen: the version prompt.
- **A snackbar** with Undo follows an action that can be undone.

[0015](decisions/0015-sheets-and-dialogs.md) chose sheets over dialogs, and
[0027](decisions/0027-one-dock-on-every-screen.md) moved them into the dock.

### States

The header and the dock stay in every state, and the status line under the
title says what is going on: offline, how old the content is, or that it
couldn't load. There are no banners. The guidelines'
[States](ui-guidelines.md#7-states) has the rule for each. Offline, the shopping
list stays editable, and the other modules are read-only from the cache
([0017](decisions/0017-loading-empty-error-offline.md)).
