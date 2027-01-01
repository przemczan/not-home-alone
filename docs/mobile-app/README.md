# Mobile app

NotHomeAlone's native mobile app for Android and iOS, in Kotlin Multiplatform
and Compose Multiplatform, on the same API, tokens and texts as the web app.
The iOS app isn't released yet ([iphone-and-ipad.md](iphone-and-ipad.md)).

- [spec.md](spec.md): the app, its foundations as a stack table, start, online and offline, the sources it shares with the web, and the design: screens by area, the navigation map, the components and what each is built on, sizes, sheets and dialogs, and states.
- [ui-guidelines.md](ui-guidelines.md): the rules every screen follows: where each action goes, panels, maps, lots of data, states, look, words, access, and a checklist before review.
- [iphone-and-ipad.md](iphone-and-ipad.md): the iOS app: what was proven in the Simulator, what needs a real device, installing it from a Mac with a free Apple ID, and what is left before the App Store.
- [design/new-design.html](design/new-design.html): the design of every screen ([0027](decisions/0027-one-dock-on-every-screen.md)), one self-contained file that opens offline: a working phone, the general layout, every module, Settings, Profile and sign-in with little and a lot of data, states, a dark theme, shared components and what changed from the first design, which was retired and is in git history.
- [design/edit-bar.html](design/edit-bar.html): the design of editing the bar in More ([0042](decisions/0042-each-member-picks-their-bar.md)): a working phone to try it on, every state, what is saved when a module is away, and the texts in both languages.
- [design/app-lock.html](design/app-lock.html): the design of the app lock ([0043](decisions/0043-app-lock.md)): a working phone to try it on, the lock screen, the setting and the recent apps on both phones, when it asks, and the texts in both languages.

## Decisions

- [0001-kmp-project-layout.md](decisions/0001-kmp-project-layout.md): `apps/mobile` with `shared`, `api-client` and `androidApp`, Gradle beside pnpm, `mobile:check` outside the JavaScript checks.
- [0002-compose-unstyled-components.md](decisions/0002-compose-unstyled-components.md): our own themed components on Compose Unstyled, not Material; no Composables UI component as it is.
- [0003-one-token-source.md](decisions/0003-one-token-source.md): `tokens.json` makes both `tokens.css` and the Kotlin theme, and `tokens:check` fails on drift.
- [0004-generated-api-client.md](decisions/0004-generated-api-client.md): openapi-generator 7.28.0 on a fixed-up copy of the OpenAPI file, committed, with a stale check, bearer auth, `ApiProblem` and `GET /api/meta` at start.
- [0005-live-updates-and-uploads.md](decisions/0005-live-updates-and-uploads.md): a Ktor WebSocket with the bearer header and replay, and our own resumable tus client.
- [0006-secure-storage-cache-offline.md](decisions/0006-secure-storage-cache-offline.md): the token behind a Keystore key on Android and in the Keychain on iOS, Room 3 for the shopping list's offline copy and outbox, everything cleared on sign-out.
- [0007-translations-on-mobile.md](decisions/0007-translations-on-mobile.md): the translations JSON converted to committed Compose string resources, checked in `pnpm test`.
- [0008-minimum-android-version.md](decisions/0008-minimum-android-version.md): Android 8.0 (API 26) and newer, targeting API 37.
- [0009-di-and-navigation.md](decisions/0009-di-and-navigation.md): Koin with its compiler plugin, and Navigation Compose with type-safe routes.
- [0010-testing.md](decisions/0010-testing.md): unit, Compose UI and Roborazzi screenshot tests on the JVM, all in `mobile:check`.
- [0011-play-and-fdroid-flavors.md](decisions/0011-play-and-fdroid-flavors.md): `play` and `fdroid` flavors; the F-Droid build contains no Google libraries, and a check enforces it.
- [0012-native-patterns-on-the-web-brand.md](decisions/0012-native-patterns-on-the-web-brand.md): the web's tokens, type, icons and words, laid out with Android's patterns: edge-to-edge, system back, bottom sheets, pull to refresh; the active tab's pill is superseded by 0034.
- [0013-navigation.md](decisions/0013-navigation.md): the web's five phone tabs with the rest in More, a back stack per tab, system and predictive back; its top bar's actions, bell and avatar and its floating button are superseded by 0027, and the active tab's pill by 0034.
- [0014-sizes-in-dp-and-sp.md](decisions/0014-sizes-in-dp-and-sp.md): 48 dp touch targets, 16 sp body text, nothing under 14 sp, the font scale never capped; supersedes 0002's 44 dp line; the tabs' labels are 12 sp by 0034.
- [0015-sheets-and-dialogs.md](decisions/0015-sheets-and-dialogs.md): actions, pickers, details and forms open from the bottom, and Undo is in a snackbar; its centred dialog, Save and close in a sheet's header and the top bar's menu are superseded by 0027.
- [0016-sign-in-from-the-server-address.md](decisions/0016-sign-in-from-the-server-address.md): the server address first, checked against `/api/meta`, then sign-in in a Custom Tab and the token swap; a link from the join page can fill the address in.
- [0017-loading-empty-error-offline.md](decisions/0017-loading-empty-error-offline.md): loading, empty states, errors with and without a cache, and offline with only the shopping list editable; its banners, the empty state's button and the floating button are superseded by 0027, and its skeletons by 0034.
- [0018-version-prompt.md](decisions/0018-version-prompt.md): a full-screen stop when the app or the server is too old, a row on Today when a newer app is out, and in the last 30 days "Update by" the date as the next step above Today's dock.
- [0019-theme-and-language-per-device.md](decisions/0019-theme-and-language-per-device.md): theme per phone; language follows the profile with a per-phone override through Android's per-app language; push keeps the profile's.
- [0020-notification-permission-in-context.md](decisions/0020-notification-permission-in-context.md): one sheet over Today after the first sign-in, then Android's dialog; after that only from Settings.
- [0021-application-id-and-package.md](decisions/0021-application-id-and-package.md): application ID `com.notnullsoft.nothomealone` for both flavors, `.debug` on debug builds, and the package `com.nothomealone`.
- [0022-sign-in-link-on-the-publishers-domain.md](decisions/0022-sign-in-link-on-the-publishers-domain.md): the sign-in code returns on the verified App Link `https://notnullsoft.pl/nothomealone/app-sign-in`, one source and a test, a shared debug key, `assetlinks.json` published by hand. Superseded by 0023.
- [0023-sign-in-link-on-the-apps-own-scheme.md](decisions/0023-sign-in-link-on-the-apps-own-scheme.md): the sign-in code returns on the app's own scheme `com.notnullsoft.nothomealone:/app-sign-in`, with no domain to verify, so sign-in works with any server; PKCE keeps a caught code useless.
- [0024-app-releases.md](decisions/0024-app-releases.md): the app released by hand as `mobile-v<version>`, apart from the server's releases; the version bumped through a pull request (both superseded by installation 0025: one release for both apps); one key for Play, F-Droid and GitHub, with reproducible F-Droid builds and no fallback. The user publishes under their own Play developer account and F-Droid inclusion request, and holds the key, backed up offline.
- [0025-item-actions-through-the-shell.md](decisions/0025-item-actions-through-the-shell.md): modules 0018 in the app: a module offers an action on other modules' items through `ModuleEntry.itemAction`, the shell routes it with `rememberItemActions`, module access per module lives in `EnabledModules`, and chat's "Send to chat" is a panel in a dock of its own over the item's screen, with a plain state holder.
- [0025-native-passkeys-on-android.md](decisions/0025-native-passkeys-on-android.md): the server trusts the release build (and the debug build outside production) with its passkeys through `/.well-known/assetlinks.json` and `android:apk-key-hash:` origins; the app signs in and confirms natively with Credential Manager when `/api/meta` says `appPasskeys`, and falls back to the Custom Tab otherwise.
- [0026-in-app-updates-for-the-github-apk.md](decisions/0026-in-app-updates-for-the-github-apk.md): the direct APK from GitHub updates itself from an App updates screen: releases listed from GitHub with no token, `SHA256SUMS` checked against keys pinned in the app, installed through `PackageInstaller`; betas only with the phone's own Include beta versions on; `REQUEST_INSTALL_PACKAGES` only in the `fdroid` manifest, checked for Play.
- [0027-one-dock-on-every-screen.md](decisions/0027-one-dock-on-every-screen.md): a header, a list and one dock with all the actions on every screen, the bell and avatar in More, a map's panel folded by default; supersedes parts of 0013, 0015 and 0017.
- [0028-the-dock-in-editors-steps-and-settings.md](decisions/0028-the-dock-in-editors-steps-and-settings.md): proposed: the format tools in the dock, a second choice above the main button, settings found by typing, and what is shown only once.
- [0029-panels-and-the-map-hold-still.md](decisions/0029-panels-and-the-map-hold-still.md): an open panel hides the search field, an option acts once its panel is gone, a screen opens once, the map moves only when asked and says when it can't be drawn, and the dots stay while writing in a chat.
- [0030-votes-and-controls-inside-a-row.md](decisions/0030-votes-and-controls-inside-a-row.md): a control inside a row has its own tap, and a vote is a set of tiles whose picked one is outlined in `primary`.
- [0031-new-event-form-through-the-shell.md](decisions/0031-new-event-form-through-the-shell.md): Calendar offers its new event form to other modules' screens through a slot, opened in their dock.
- [0032-outside-calendars-are-outlined.md](decisions/0032-outside-calendars-are-outlined.md): an outside calendar has one of the eight member colours, only as an outline, with the rss icon and its name.
- [0033-ios-app.md](decisions/0033-ios-app.md): iOS targets and the `iosApp` Xcode project, iOS 16 and newer, a build started in the Simulator on GitHub's Macs, the iOS code compiled on Linux in `mobile:check`, and what iOS leaves out.
- [0034-calm-motion-and-loading.md](decisions/0034-calm-motion-and-loading.md): one 200 ms fade between all screens, a spinner only once a load takes over 300 ms, a dock that never changes its kind while loading, and an orange icon with no pill for the selected tab; supersedes parts of 0012, 0013, 0014 and 0017.
- [0035-two-backs-leave-the-app.md](decisions/0035-two-backs-leave-the-app.md): Back on Today says "Press Back again to exit", and a second one while that shows leaves the app; supersedes a part of 0013.
- [0036-picking-rows-to-delete.md](decisions/0036-picking-rows-to-delete.md): "Select items" in a list's options picks rows to delete together, with Select all and one question.
- [0037-the-look-and-habits-of-ios.md](decisions/0037-the-look-and-habits-of-ios.md): the approved design with iOS's swipe back, time wheels, app theme on the status bar and keyboard, and secrets covered in the app switcher; what Apple's accessibility audit found, and what to try with VoiceOver on a real phone.
- [0038-sharing-this-phones-location-on-ios.md](decisions/0038-sharing-this-phones-location-on-ios.md): how an iPhone shares its location: standard updates while it moves, suspended while it rests and woken when it leaves, with no "locate now".
- [0039-sign-in-and-live-updates-on-ios.md](decisions/0039-sign-in-and-live-updates-on-ios.md): sign-in in the system's browser sheet, the token in the Keychain, iOS's own language setting for the app, and UI tests in the Simulator against a server started in the same run.
- [0040-files-photos-and-sharing-on-ios.md](decisions/0040-files-photos-and-sharing-on-ios.md): iOS's own pickers, camera, share sheet and preview, each picked file copied into the app's cache first, a HEIC photo turned into a JPEG, and two limits: no sharing into chat from other apps, and uploads that pause with the app.
- [0041-family-map-on-ios.md](decisions/0041-family-map-on-ios.md): the family map on iOS from Android's MapLibre code, with no Google Maps, the session on every tile request until sign-out, and a UI test that draws a small made-up map from the server.
- [0042-each-member-picks-their-bar.md](decisions/0042-each-member-picks-their-bar.md): each member picks the three modules between Today and More in an edit mode of More, kept on the server; a module that is away gives its place to the next one and gets it back; supersedes the fixed tabs of 0013 and 0027.
- [0043-app-lock.md](decisions/0043-app-lock.md): an optional lock on each phone, opened with the fingerprint, face or screen lock: what counts as leaving, trips the app starts itself, what waits while locked, the recent apps, signing out, and what it doesn't protect.
- [0044-orange-only-for-main-actions.md](decisions/0044-orange-only-for-main-actions.md): which wide buttons are orange and which are grey, and the grey paperclip of a chat.

## Research

- [research/kmp-stack.md](research/kmp-stack.md): current Kotlin, Compose Multiplatform, AGP and Gradle; layout, Gradle in a monorepo, lint, navigation, DI, local and secure storage, testing.
- [research/compose-unstyled.md](research/compose-unstyled.md): what Compose Unstyled offers, its health and licence, our 53 web components mapped onto it, and Composables UI.
- [research/openapi-kotlin-clients.md](research/openapi-kotlin-clients.md): openapi-generator, Fabrikt and ogen tried on our OpenAPI file; the Ktor WebSocket and tus on KMP.
- [research/f-droid.md](research/f-droid.md): F-Droid's inclusion rules, Anti-Features, builds and signing, Google's developer verification, and flavors that keep Google code out.
- [research/minimum-android-version.md](research/minimum-android-version.md): Play's target rule, the libraries' minimums and device reach per Android version.

## Links

- [Docs index](../README.md)
- [releasing.md](releasing.md): the app's release runbook: one-time setup, each release, secrets, checking a release, and the release key's backup, rotation and loss ([0024](decisions/0024-app-releases.md), [installation 0025](../installation/decisions/0025-one-release-for-both-apps.md)).
- [architecture › The mobile app](../architecture/spec.md#the-mobile-app), with [0006](../architecture/decisions/0006-api-shape-and-versioning.md), [0007](../architecture/decisions/0007-mobile-app-authentication.md), [0008](../architecture/decisions/0008-file-storage.md), [0012](../architecture/decisions/0012-translations.md) and [0014](../architecture/decisions/0014-telling-old-apps-to-update.md).
- [live-updates › The mobile app](../live-updates/spec.md#the-mobile-app) and the shopping list's offline [0007](../live-updates/decisions/0007-shopping-list-offline-queue.md) and [0008](../live-updates/decisions/0008-shopping-list-offline-merge.md).
- [notifications 0008](../notifications/decisions/0008-mobile-app-push.md): how push reaches the app, with Google's part in the `play` flavor of 0011.
- [design-system](../design-system/README.md): the tokens, sizes and phone navigation the app follows.
- Tasks that build on this: [Design the native mobile app](/tasks/373c3cd2-48f6-4887-968c-1208d593e9c8) and [Set up apps/mobile](/tasks/0c018b58-7739-4eee-a170-a7a4405cb2a8), in the [Native mobile app](/work/initiatives/0f0fec75-8c9f-4a67-8fba-62a9203f5480) Initiative.

## Open questions

- Does ogen give sealed unions on our OpenAPI file, enough to replace openapi-generator by a later ADR? (Prototype)
- Do Compose Unstyled's components work with VoiceOver on iOS? Answer before the iOS app is released. (Prototype)
  It needs a real iPhone: what to try is in [0037](decisions/0037-the-look-and-habits-of-ios.md#to-try-with-voiceover-on-a-real-iphone).
- Bought items clear with an Undo snackbar, where the web asks in a dialog first. Should the web follow? (Grilling)

## Answered questions

- Which library for Markdown parsing in the note editor works on KMP, on both flavors? The calendar grid and the note editor are our own, and the authenticator app's QR code is the server's ready-made image, which the phone only draws, so none of them needs a library. (Research)
  **Answered:** [org.jetbrains:markdown](https://github.com/JetBrains/markdown) 0.7.18, Apache-2.0,
  with its GitHub flavour. It is pure Kotlin on every KMP target with only the Kotlin standard library
  under it, so it fits the F-Droid build (`checkFdroidClasspath` passes). It only parses: the note
  editor's own writer (`notes/markdown/MarkdownWriter.kt`) writes Markdown back in the form the web's
  Tiptap editor writes ([design-system 0012](../design-system/decisions/0012-tiptap-markdown-editor.md)),
  so a note saved on the phone diffs cleanly on the web, and Markdown the editor doesn't make is kept as
  it is.
- Does iOS's URLSession send a hand-set `Authorization` header on the socket's upgrade? (Prototype)
  **Answered:** yes. In the iOS 26 Simulator the app's socket reached a real server with the header, was
  accepted, and brought live updates ([0039](decisions/0039-sign-in-and-live-updates-on-ios.md)).
