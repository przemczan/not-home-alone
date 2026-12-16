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
  further
  ([0004](decisions/0004-generated-api-client.md),
  [0018](decisions/0018-version-prompt.md),
  [architecture 0014](../architecture/decisions/0014-telling-old-apps-to-update.md)).
- It then opens the server address screen when no address is saved, the
  sign-in screen when there is an address but no token, and the signed-in app
  otherwise ([0016](decisions/0016-sign-in-from-the-server-address.md)); the
  Play build can also sign in with the phone's Google account
  ([accounts 0026](../accounts-and-access/decisions/0026-phone-google-account-sign-in.md)).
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

### Sources it shares with the web

| Shared source                               | Generated for the phone                | Check                       |
| ------------------------------------------- | -------------------------------------- | --------------------------- |
| `packages/contracts/openapi.json`           | `apps/mobile/api-client`               | `mobile:check`              |
| `packages/design-system/tokens/tokens.json` | `Tokens.kt` and the Geist fonts        | `tokens:check`, `pnpm test` |
| `packages/translations/locales/`            | `composeResources/values*/strings.xml` | `pnpm test`                 |

## Design

Every screen and state, in light and dark, with a note per screen on the
native patterns it uses and the docs it implements:
[design/mobile-app.html](design/mobile-app.html). It opens offline, with the
fonts, icons and logo inline. Screens use the web's brand and tokens, laid out
the Android way ([0012](decisions/0012-native-patterns-on-the-web-brand.md)).

| Area                                               | Screens                                                                                                                                                                                                  |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Sign-in](design/mobile-app.html#a-signin)         | server address and its errors, Custom Tab, finishing, failed, notification ask ([0016](decisions/0016-sign-in-from-the-server-address.md), [0020](decisions/0020-notification-permission-in-context.md)) |
| [App shell](design/mobile-app.html#a-shell)        | More sheet, account sheet, system and predictive back, few modules ([0013](decisions/0013-navigation.md))                                                                                                |
| [Today](design/mobile-app.html#a-today)            | Today, Notifications                                                                                                                                                                                     |
| [Profile](design/mobile-app.html#a-profile)        | profile, photo from camera or gallery, crop, sign out with queued changes                                                                                                                                |
| [Settings](design/mobile-app.html#a-settings)      | notifications, quiet hours, theme, language, sessions, about ([0019](decisions/0019-theme-and-language-per-device.md))                                                                                   |
| [Shopping list](design/mobile-app.html#a-shopping) | lists, one list, quick add, item sheet, bought items, shopping mode, offline and merging                                                                                                                 |
| [Chat](design/mobile-app.html#a-chat)              | conversations, one conversation, actions, attach, upload queue and errors, image viewer, share in, mentions                                                                                              |
| [Notes](design/mobile-app.html#a-notes)            | notes, a folder, editor, checklist, version history, save conflict, actions                                                                                                                              |
| [Tasks](design/mobile-app.html#a-tasks)            | My / All / Completed, a task, new task, approval, points and rewards, comments, "Done!", repeat                                                                                                          |
| [Calendar](design/mobile-app.html#a-calendar)      | month, week, day, list, member filter, an event, new event, changing a repeating event                                                                                                                   |
| [States](design/mobile-app.html#a-states)          | skeleton, empty per module, error, offline, pull to refresh, snackbar, confirm, switched off, not available ([0017](decisions/0017-loading-empty-error-offline.md))                                      |
| [Version prompt](design/mobile-app.html#a-version) | update the app, the server needs an update, a newer app available ([0018](decisions/0018-version-prompt.md))                                                                                             |

### Navigation

As the web on a phone ([0013](decisions/0013-navigation.md),
[design-system 0008](../design-system/decisions/0008-phone-navigation.md)):

- **Sign-in** (no bottom bar): server address → Sign in → Custom Tab →
  Finishing → Today, with the notification ask over it the first time. An
  app or server too old stops at the version prompt. On the Play build, when
  the server reports `googleAccountSignIn`, the screen also offers "Continue
  with Google": Android's account picker signs in without the browser
  ([accounts 0026](../accounts-and-access/decisions/0026-phone-google-account-sign-in.md)).
  It needs an enabled Google provider on the server and a member who linked
  that Google account; a member who needs a second factor is sent to the
  browser sign-in. F-Droid builds have only the browser sign-in. Setup of the
  Google clients is in `apps/mobile/google-sign-in/README.md`.
- **Bottom bar:** Today, Shopping, Calendar, Chat, More. Each tab keeps its
  own back stack.
  - **Today** → an item opens in its module.
  - **Shopping** → Lists → one list → item sheet; shopping mode.
  - **Calendar** → month, week, day or list → event sheet → edit; New event.
  - **Chat** → Conversations → one conversation → image viewer; actions and
    attach sheets.
  - **More** (a sheet) → Tasks → task sheet → edit; New task; Rewards. →
    Notes → folder → note → version history. → Settings.
- **Tab roots' top bar:** the bell → Notifications; the avatar → the account
  sheet → Profile, Settings, Sign out.
- **Settings** → Notifications → quiet hours; Theme and Language sheets;
  Sessions; About. Admin pages open the web.
- **With four modules or fewer** each is a tab and More goes.
- **Back** closes the keyboard, then a sheet or dialog, then a pushed screen;
  on a tab root it goes to Today, and on Today it leaves the app.
- **A push notification** opens its item with the module's root under it.
- **A share from another app** opens a screen over that app to pick the
  conversation and add a message; Send opens the conversation with the upload
  in the composer.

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
| SegmentedControl          | Unstyled `RadioGroup`                     | our look; Tasks' My / All / Completed, Calendar's views                        |
| Chip                      | Unstyled `Checkbox` or `RadioGroup`       | filters, categories, members                                                   |
| Badge, Count, Dot         | Foundation                                |                                                                                |
| Avatar                    | Unstyled `Avatar`                         | photo through Coil 3, or initials on the member colour                         |
| AvatarStack               | Foundation                                | over our Avatar                                                                |
| Card                      | Foundation                                |                                                                                |
| ListRow                   | Foundation, tappable on Unstyled `Button` | 56 dp, 72 dp with two lines                                                    |
| Alert                     | Foundation                                | info, success, warning, danger                                                 |
| OfflineBanner             | Foundation                                | under the top bar                                                              |
| Snackbar                  | Foundation                                | our own host and queue, above the bottom bar                                   |
| ProgressBar               | Unstyled `Progress`                       |                                                                                |
| Spinner                   | Unstyled `Progress`                       | indeterminate                                                                  |
| Skeleton                  | Foundation                                |                                                                                |
| TopBar                    | Foundation                                | 56 dp plus the status bar inset                                                |
| BottomBar                 | Foundation, tabs on Unstyled `Button`     | 64 dp plus the gesture inset                                                   |
| BottomSheet               | Unstyled `Drawer`                         | snap points; can be made not dismissable                                       |
| Dialog                    | Unstyled `Dialog`                         | blocking questions only                                                        |
| Menu                      | Unstyled `DropdownMenu`                   | a top bar's overflow                                                           |
| PullToRefresh             | Foundation                                | nested scroll and our indicator                                                |
| TimeWheel                 | Foundation                                | snapping lazy columns; quiet hours, event and task times                       |
| CalendarGrid              | Foundation                                | our own month grid, with a dot per member colour                               |
| TimeGrid                  | Foundation                                | our own week and day grid                                                      |
| MessageBubble             | Foundation                                | replies, reactions, attachments, "Seen by"                                     |
| Composer, MentionInput    | Unstyled `TextField`                      | our own mention popup and ranges                                               |
| ReactionPicker            | Unstyled `Drawer`                         | our own emoji grid                                                             |
| UploadQueue               | Unstyled `Progress`                       | in our own rows, with retry                                                    |
| ImageViewer               | Foundation                                | zoom, pan and swipe; a library is an open question                             |
| NoteEditor, FormatToolbar | Foundation                                | our own Markdown editor on `BasicTextField`; the toolbar docks on the keyboard |
| Crop                      | Foundation                                | square crop for the profile photo                                              |
| EmptyState                | Foundation                                | icon, line, action                                                             |

### Sizes

Every control and tappable row is at least 48 × 48 dp. Body text is 16 sp,
and no text is under 14 sp. Text follows the system font scale and is never
capped; rows and bars grow with it. Other sizes are the tokens' pixels read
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
