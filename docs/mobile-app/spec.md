# Mobile app spec

NotHomeAlone's native mobile app: an Android app in Kotlin Multiplatform and
Compose Multiplatform, with iOS added later, on the same `/api/v1` as the web
app. The Foundations below are decided; the Design is the next Task's.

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

| Part | Choice | ADR |
| --- | --- | --- |
| Layout | `apps/mobile`: `shared` (KMP, Compose Multiplatform UI), `api-client`, `androidApp`; `iosApp` later | [0001](decisions/0001-kmp-project-layout.md) |
| Toolchain | Kotlin 2.4.x, Compose Multiplatform 1.12.x, AGP 9.5.x, Gradle 9.9.x wrapper, JDK 21 | [0001](decisions/0001-kmp-project-layout.md) |
| Checks | ktlint (kotlinter); `pnpm mobile:check` and `mobile:build`, outside `pnpm lint/test/build` | [0001](decisions/0001-kmp-project-layout.md) |
| Components | our own, on Compose Unstyled 2.11.x and Compose Foundation; no Material, no Composables UI as it is | [0002](decisions/0002-compose-unstyled-components.md) |
| Design tokens | `tokens.json` → `tokens.css` and a committed `Tokens.kt`, one script, `tokens:check` | [0003](decisions/0003-one-token-source.md) |
| API client | openapi-generator 7.28.0, `kotlin` + `multiplatform` (Ktor), committed, stale check | [0004](decisions/0004-generated-api-client.md) |
| Errors | one `ApiProblem` for every problem+json answer | [0004](decisions/0004-generated-api-client.md) |
| Live updates | Ktor WebSocket to `/api/v1/events`, bearer header, replay | [0005](decisions/0005-live-updates-and-uploads.md) |
| Uploads | our own tus 1.0.0 client on Ktor, resumable | [0005](decisions/0005-live-updates-and-uploads.md) |
| Token store | `SecureStore`: Keystore key + Tink + DataStore; Keychain later | [0006](decisions/0006-secure-storage-cache-offline.md) |
| Local data | Room 3: shopping list offline copy and outbox, upload resume state | [0006](decisions/0006-secure-storage-cache-offline.md) |
| Translations | `packages/translations` JSON → committed Compose string resources, checked | [0007](decisions/0007-translations-on-mobile.md) |
| Android versions | `minSdk` 26, `compileSdk` and `targetSdk` 37 | [0008](decisions/0008-minimum-android-version.md) |
| DI | Koin 4.2.x with its compiler plugin, `verify()` in tests | [0009](decisions/0009-di-and-navigation.md) |
| Navigation | Navigation Compose, type-safe routes, one graph per module | [0009](decisions/0009-di-and-navigation.md) |
| Tests | kotlin.test, Turbine, Compose UI tests on `jvm()`, Roborazzi | [0010](decisions/0010-testing.md) |
| Flavors | `play` and `fdroid`; Google libraries only in `play`, checked | [0011](decisions/0011-play-and-fdroid-flavors.md) |

### At start

- The app asks for the server's address once, then calls `GET /api/meta`.
  With no API version in common, it says whether the app or the server needs
  updating and goes no further
  ([0004](decisions/0004-generated-api-client.md),
  [architecture 0014](../architecture/decisions/0014-telling-old-apps-to-update.md)).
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

| Shared source | Generated for the phone | Check |
| --- | --- | --- |
| `packages/contracts/openapi.json` | `apps/mobile/api-client` | `mobile:check` |
| `packages/design-system/tokens/tokens.json` | `Tokens.kt` and the Geist fonts | `tokens:check`, `pnpm test` |
| `packages/translations/locales/` | `composeResources/values*/strings.xml` | `pnpm test` |

## Design

Left for [Design the native mobile app](/tasks/373c3cd2-48f6-4887-968c-1208d593e9c8):
the phone's component list (starting from
[compose-unstyled.md](research/compose-unstyled.md#our-components-against-it)),
screens, navigation per module and the libraries for the calendar, image
viewer, Markdown and QR codes.
