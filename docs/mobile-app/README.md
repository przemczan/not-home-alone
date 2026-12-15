# Mobile app

NotHomeAlone's native mobile app: Android first in Kotlin Multiplatform and
Compose Multiplatform, iOS later, on the same API, tokens and texts as the web
app.

- [spec.md](spec.md): the app, its foundations as a stack table, start, online and offline, the sources it shares with the web, and the design left for the design Task.

## Decisions

- [0001-kmp-project-layout.md](decisions/0001-kmp-project-layout.md): `apps/mobile` with `shared`, `api-client` and `androidApp`, Gradle beside pnpm, `mobile:check` outside the JavaScript checks.
- [0002-compose-unstyled-components.md](decisions/0002-compose-unstyled-components.md): our own themed components on Compose Unstyled, not Material; no Composables UI component as it is.
- [0003-one-token-source.md](decisions/0003-one-token-source.md): `tokens.json` makes both `tokens.css` and the Kotlin theme, and `tokens:check` fails on drift.
- [0004-generated-api-client.md](decisions/0004-generated-api-client.md): openapi-generator 7.28.0 on a fixed-up copy of the OpenAPI file, committed, with a stale check, bearer auth, `ApiProblem` and `GET /api/meta` at start.
- [0005-live-updates-and-uploads.md](decisions/0005-live-updates-and-uploads.md): a Ktor WebSocket with the bearer header and replay, and our own resumable tus client.
- [0006-secure-storage-cache-offline.md](decisions/0006-secure-storage-cache-offline.md): the token behind a Keystore key, Room 3 for the shopping list's offline copy and outbox, everything cleared on sign-out.
- [0007-translations-on-mobile.md](decisions/0007-translations-on-mobile.md): the translations JSON converted to committed Compose string resources, checked in `pnpm test`.
- [0008-minimum-android-version.md](decisions/0008-minimum-android-version.md): Android 8.0 (API 26) and newer, targeting API 37.
- [0009-di-and-navigation.md](decisions/0009-di-and-navigation.md): Koin with its compiler plugin, and Navigation Compose with type-safe routes.
- [0010-testing.md](decisions/0010-testing.md): unit, Compose UI and Roborazzi screenshot tests on the JVM, all in `mobile:check`.
- [0011-play-and-fdroid-flavors.md](decisions/0011-play-and-fdroid-flavors.md): `play` and `fdroid` flavors; the F-Droid build contains no Google libraries, and a check enforces it.

## Research

- [research/kmp-stack.md](research/kmp-stack.md): current Kotlin, Compose Multiplatform, AGP and Gradle; layout, Gradle in a monorepo, lint, navigation, DI, local and secure storage, testing.
- [research/compose-unstyled.md](research/compose-unstyled.md): what Compose Unstyled offers, its health and licence, our 53 web components mapped onto it, and Composables UI.
- [research/openapi-kotlin-clients.md](research/openapi-kotlin-clients.md): openapi-generator, Fabrikt and ogen tried on our OpenAPI file; the Ktor WebSocket and tus on KMP.
- [research/f-droid.md](research/f-droid.md): F-Droid's inclusion rules, Anti-Features, builds and signing, Google's developer verification, and flavors that keep Google code out.
- [research/minimum-android-version.md](research/minimum-android-version.md): Play's target rule, the libraries' minimums and device reach per Android version.

## Links

- [Docs index](../README.md)
- [architecture › The mobile app](../architecture/spec.md#the-mobile-app), with [0006](../architecture/decisions/0006-api-shape-and-versioning.md), [0007](../architecture/decisions/0007-mobile-app-authentication.md), [0008](../architecture/decisions/0008-file-storage.md), [0012](../architecture/decisions/0012-translations.md) and [0014](../architecture/decisions/0014-telling-old-apps-to-update.md).
- [live-updates › The mobile app](../live-updates/spec.md#the-mobile-app) and the shopping list's offline [0007](../live-updates/decisions/0007-shopping-list-offline-queue.md) and [0008](../live-updates/decisions/0008-shopping-list-offline-merge.md).
- [notifications 0008](../notifications/decisions/0008-mobile-app-push.md): how push reaches the app, with Google's part in the `play` flavor of 0011.
- [design-system](../design-system/README.md): the tokens, sizes and phone navigation the app follows.
- Tasks that build on this: [Design the native mobile app](/tasks/373c3cd2-48f6-4887-968c-1208d593e9c8) and [Set up apps/mobile](/tasks/0c018b58-7739-4eee-a170-a7a4405cb2a8), in the [Native mobile app](/work/initiatives/0f0fec75-8c9f-4a67-8fba-62a9203f5480) Initiative.

## Open questions

- What are the app's application ID and Kotlin package, which can't change once on Play? (Grilling)
- Who publishes to Play and F-Droid, under which developer account, and who holds the signing key? (Grilling)
- Does ogen give sealed unions on our OpenAPI file, enough to replace openapi-generator by a later ADR? (Prototype)
- Does iOS's URLSession send a hand-set `Authorization` header on the socket's upgrade? Answer before the iOS target ships. (Prototype)
- Do Compose Unstyled's components work with VoiceOver on iOS? Answer before the iOS target ships. (Prototype)
