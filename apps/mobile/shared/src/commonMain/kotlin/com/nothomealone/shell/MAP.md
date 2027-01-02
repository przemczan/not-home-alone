# Mobile shell: module map

The signed-in app around the modules: its NavController, tabs, More, Back and the slots one module offers another.
It has no `shell` folder in `androidMain`, `iosMain`, `phoneMain` or `jvmMain`; tests are in the `shell` folders under `commonTest` and `jvmTest`, and in `apps/mobile/iosApp/UITests`.
On Android, `MainActivity` (`apps/mobile/androidApp`) hands it shares and notification taps; nothing on iOS does.

## Owns

- The app's outer graph (`AppShell`, by session) and the signed-in one (`SignedInShell`, `ShellNavigation`), with `ScreenTransitions`.
- `ShellNavigator`, the only way a module's screens move around.
- The dock's tabs, More and the bar editor: `ShellTabs`, `MemberBar`, `BarEdit`, `BarEditor`, `MainScreenDock` in `MainTabs.kt`.
- The routers for slots between modules (`ItemActionRouter`, `NewEventRouter`, `PlacePickerRouter` and the others in the subfolders).
- Confirm it's you (`RecentSignIn`, `ConfirmItsYouHost`), `AccountScreenEntry` for Profile and Settings, and the Koin module `shellModule`.

## Talks to

- **Modules**: each registers `single { … } bind ModuleEntry::class` (in `modules/`) in its own Koin module, which `appModule` in `di/Koin.kt` includes. `ModuleEntry.graph` adds its screens and `rootRoute` is its tab root.
- **Profile and Settings**: `bind AccountScreenEntry::class`.
- **Today**: `TodayRoute` is the start destination; `PressBackAgainToExit` (in `today/`) handles Back there, with an `expect` value per platform.
- **Live updates**: `TrackModulesOnBackStack` fills `ModulesOnBackStack`, which says whose `liveEvents` the socket subscribes to.
- **Links, pushes, shares**: `SignedInShell` opens what `NotificationTaps` and `ShareInbox` hold, and `ShellNavigation` finds a link's screen with `LinkRouter`.
- **Server**: `MemberBar` reads and saves `/api/v1/account/bar` through `SignedInApi`, and `EnabledModules` lists the modules.

## Traps

- A screen of a module must be added by its `ModuleEntry.graph`, because `addModuleScreens` records which destinations are the module's. One added elsewhere doesn't count for the module, so opened from another tab it may get none of its live events (`ShellNavigation.moduleKeysOf`).
- Routes passed to `push` must compare by value (`data object` or `data class`), because `push` compares them to drop a second quick tap. `launchSingleTop` is not used since it would replace a chat with another chat (`ShellNavigation.push`).
- `push` of the shown tab's own root, when that is a module's, pops back to it instead, because a second copy would be taken for the tab's root when the tab is left (`ShellNavigation.push`).
- Members is a main screen in More: open it with `openMembers`, never `push`, or the tab under it stays selected and comes back on Members. Only Settings pushes it (`openMembers`, commit 16cc51a9a).
- A new main screen in More that belongs to no module must be added to More's `selected` test in `dockTabs`, which names `MembersRoute` and Settings; otherwise no tab is selected.
- Every main screen draws its dock with `MainScreenDock`, not `Dock`. It shows the tabs and More's panel, closes the screen's own panel as More opens, and shows the shell's messages.
- `LocalMainTabs` and `LocalSignedInMember` throw outside the shell, so a test of a screen that reads them must provide them. `MainTabsFixture.kt` has `mainTabs` and `noMainTabs` for the first.
- A new module takes the highest `ModuleTab.order`, so it comes last and moves nobody's tabs: it starts in More, or in a bar place no other open module fills (`barPlaces`).
- `ModuleEntry.unreadCount` and `AccountScreenEntry.unreadCount` are made once, not in a getter, because the bar collects again for each new flow.
- A form or person slot shows only the first registered module that offers it and is open with the needed permission, so a second offer of the same slot stays hidden (`firstOfferedSlot`). Item actions list every offer open to the member, except the item's own module's.
- Whatever opens by itself must wait while `coveredByAppLock` is true, and open once, as `ShowPendingShare` and `ShowTappedNotification` do ([0043](../../../../../../../../../docs/mobile-app/decisions/0043-app-lock.md)).
- A write the server marks `recentSignIn` goes through `RecentSignInRunner.run`, which asks and repeats it. Without it the member only gets an error (`RecentSignIn`).
- `ConfirmItsYouHost` is drawn only by `SignedInShell`, so a `RecentSignIn.run` outside the signed-in shell would wait with no prompt.
- `MemberBar` takes only a `ProblemTypes.NOT_FOUND` answer as "no bar on this server", because a proxy's 404 while the server is away must not take the member's bar (`fetchPickedOrDefault`).
- Save the bar from `BarEdit.picks`, not from what shows: a place keeps its pick while that module is away (`BarEdit.resolvePicks`, `BarEditTest`).

## Docs

- [Mobile app spec: Navigation](../../../../../../../../../docs/mobile-app/spec.md#navigation): what each tab, More and Back do.
- [UI guidelines](../../../../../../../../../docs/mobile-app/ui-guidelines.md): read before changing a screen.
- [0013 Navigation](../../../../../../../../../docs/mobile-app/decisions/0013-navigation.md), [0035 Two Backs](../../../../../../../../../docs/mobile-app/decisions/0035-two-backs-leave-the-app.md), [0042 The bar](../../../../../../../../../docs/mobile-app/decisions/0042-each-member-picks-their-bar.md).
- [0025 Item actions](../../../../../../../../../docs/mobile-app/decisions/0025-item-actions-through-the-shell.md) and [0031 New event form](../../../../../../../../../docs/mobile-app/decisions/0031-new-event-form-through-the-shell.md): how slots work.
