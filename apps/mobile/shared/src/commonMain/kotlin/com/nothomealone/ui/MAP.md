# Mobile UI components: module map

The app's own design system in Compose, used by every screen. Platform `actual`s are in the `ui/theme` and `ui/components` folders of `androidMain`, `iosMain` and `jvmMain`; tests are in the `ui` folders of `commonTest`, `jvmTest` and `androidHostTest`, with reference images in `apps/mobile/shared/screenshots`.

## Owns

- `theme/`: `NhaTheme`, the generated `Tokens.kt`, member colours (`memberColor`), `ThemeMode`, reduced motion and `SystemFollowsTheme`.
- `components/`: the shared parts, above all `ScreenLayout`, `Dock`, `DockPanel` and `ScreenRow`. None uses Material.
- `mentions/`: `MentionInput` and mention text.
- `catalogue/`: the debug build's `ComponentCatalogue`, whose `catalogueEntries` are also what `ComponentScreenshotTest` draws.

## Talks to

- **Design system package**: `Tokens.kt` and the fonts are written by `packages/design-system/scripts/build-tokens.ts`; icons by `build-mobile-icons.ts`.
- **App root**: `InPhoneLook` in `App.kt` wraps each window in `SystemFollowsTheme` and `NhaTheme`.
- **Shell**: `MainScreenDock` adds the tabs and More to `Dock`.
- **App lock**: windows of their own call `HideWindowUnderAppLock`.
- **Translations**: texts come from `composeResources`, generated from `packages/translations`.

## Traps

- Never edit `Tokens.kt` by hand: change `tokens.json`, or `build-tokens.ts` for what isn't a token, and run the tokens script, which writes over it.
- A new `Res.drawable.ic_*` needs the design system's `mobile-icons` script, which writes the drawable for each Lucide icon the code uses (`build-mobile-icons.ts`).
- A `DockPanel`'s `content` and `row` are still drawn while it closes, after the screen dropped its state, so they must hold the values they draw rather than read state that is null by then (`DockPanel`).
- A `DockPanel`'s `key` says which panel it is: a new key starts with fresh state, so a key that changes while the member types loses the form (`DockPanel.key`).
- Build a screen's panel inside `screenPanel` when what composes depends on what is open, or the `Dock` composed after it starts over and drops the field being typed in (`ScreenPanel.kt`).
- A view model made for a panel or sheet needs `rememberOwnViewModelStoreOwner` or `OwnViewModelStore` (in `shell/`), or it lives as long as the screen and reopens with the old draft.
- What an option in a panel opens goes through `closeThen`, so it never shows over a panel that is still closing (`DockState.closeThen`).
- `Dock` takes Back for the keyboard, then the panel, then a resting panel. Compose a screen's own Back handler for leaving, as on Today, before its dock, so the dock's layers close first (`PressBackAgainToExit`).
- A new dialog or popup is a window over the app lock's screen, so its content must call `HideWindowUnderAppLock`, as `PanelOverScreen` does. An Android framework dialog has no such content and follows `whileCovered`, as `TimePicker.android.kt` does.
- Keep a field's text that the ViewModel holds with `rememberHeldTextFieldState`: a late echo of an earlier edit otherwise drops letters, and saved instance state would keep passwords (`HeldTextFieldState.kt`).
- `systemReducedMotion` is always false on the JVM, so a test of still motion provides `LocalReducedMotion` inside `NhaTheme`.
- Android's status bar icons also depend on `blackScreensShown`, not only the theme, and are set again on each configuration change (`SystemFollowsTheme.android.kt`, `SystemFollowsThemeTest`).
- A new part goes in `catalogueEntries`, or it has no reference image. Each entry is drawn in light and dark at 100% and 200% text, and must fit the test's window height (`ComponentScreenshotTest`).
- Material is excluded from every configuration in `apps/mobile/shared/build.gradle.kts` (`materialGroups`), so a Material import doesn't compile ([0002](../../../../../../../../../docs/mobile-app/decisions/0002-compose-unstyled-components.md)).

## Docs

- [UI guidelines](../../../../../../../../../docs/mobile-app/ui-guidelines.md): read first; [12. Building and changing screens](../../../../../../../../../docs/mobile-app/ui-guidelines.md#12-building-and-changing-screens) and [13. Before review](../../../../../../../../../docs/mobile-app/ui-guidelines.md#13-before-review).
- [Mobile app spec: Components](../../../../../../../../../docs/mobile-app/spec.md#components): each part, what it is built on, and how its look follows the surface.
- [apps/mobile README](../../../../../../../README.md): `pnpm mobile:screenshots` and generated files.
- [Design system spec: Member colours](../../../../../../../../../docs/design-system/spec.md#member-colours): the mix `customMemberColour` follows.
- [0003 One token source](../../../../../../../../../docs/mobile-app/decisions/0003-one-token-source.md), [0010 Testing](../../../../../../../../../docs/mobile-app/decisions/0010-testing.md), [0027 One dock](../../../../../../../../../docs/mobile-app/decisions/0027-one-dock-on-every-screen.md).
