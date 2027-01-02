# Tasks and rewards in the mobile app: module map

Tasks and Rewards, two modules of the app (`tasksModule`, `rewardsModule`), with all Rewards code in `rewards/` under this folder. The other source sets are listed below.

- **Tests**: `apps/mobile/shared/src/commonTest/kotlin/com/nothomealone/tasks` and `apps/mobile/shared/src/jvmTest/kotlin/com/nothomealone/tasks`.
- **Android and iOS**: no task or reward code in `androidMain`, `iosMain`, `phoneMain`, `jvmMain` or `apps/mobile/androidApp`, so no local alarms and no widgets.
- **iOS tests**: `apps/mobile/iosApp` only drives both screens, in `UITests/ModulesJourney.swift`.

## Owns

- Each module's shell entry, routes, DI and live invalidations: `TasksModuleEntry`, `RewardsModuleEntry`, `TasksEvents`, `RewardsEvents`.
- Data: `TasksRepository` (`ApiTasksRepository`) and `RewardsRepository` (`ApiRewardsRepository`) over the `QueryCache`, mappers in `TaskMapping.kt` and `RewardsMapping.kt`.
- Who may do what, worked out on the phone: `TaskViewer`, `RewardsViewer`, `RewardsRules.kt`.
- The Tasks screen (`TasksViewModel`, `TasksScreen`), the task and form panels (`TaskPanelsState`, `TaskViewModel`, `TaskFormViewModel`, `TaskDraft`).
- Ticking, approving, sending back and undo, shared by the list, a task's panel and Today: `TaskActions`, `TaskNotice`, `WellDoneState`.
- Tasks' parts of other screens: `TasksTodaySection`, `TasksTodayAdding`, `TaskSuggestionSlot`, `TasksNotificationSettings`.
- Rewards screens: `RewardsScreen`, `PointsHistoryScreen`, their view models, and `RewardsActs`.

## Talks to

- **Server**: the generated `DefaultApi` through `SignedInApi`, plus `TasksApi` for changing a task. Reminders arrive as the server's push.
- **Shell**: both entries are bound as `ModuleEntry`, in modules that `di/Koin.kt` includes; `TaskSuggestionSlot` is bound as `SuggestionSlot`, so Today names no module.
- **Links**: `/tasks/<id>` opens `TaskRoute`; `/rewards` pages open `RewardsRoute` or `PointsHistoryRoute`; `movedTo` forwards the old `/tasks/points` and `/tasks/rewards`.
- **Comments**: `TaskCommentsSource` implements `CommentsSource` for the shared comments panel.
- **Other modules' actions**: a task's panel offers them through `ItemActionRouter` with a `StoredLink`.
- **Between the two**: Rewards reads `TasksRepository` for points waiting for approval (`rewardsPeopleOf`). Tasks opens `RewardsRoute`, and `TaskViewer.rewardsOn` hides points while Rewards is off.
- **Members, session, permissions**: `MembersRepository`, `AuthRepository`, `EnabledModules`, and the family's time zone (`familyTimeZone`).

## Traps

- `ApiTasksRepository` never invalidates Rewards, though marking done, approving and undoing move points; only live events do. A new event that moves points needs a line in `RewardsModuleEntry.invalidations`.
- The generated client drops null fields, but the change route reads a missing field as "unchanged". A newly clearable field needs `FieldChange` in `TaskChanges` and an explicit `JsonNull` in `changeTaskBody`. Use `TasksApi`, not `changeTask` of `DefaultApi`.
- The generator makes a class per route, so `TaskMapping.kt` has six mappers for a task (list, get, create, change, mark done, undo). All call `taskOf`: give a new `Task` field no default there or in `Task`, so the compiler finds every mapper that leaves it out.
- `TaskActions.justTicked` keeps a ticked row in the open lists while its snackbar or Done! panel shows. A new open list needs `withJustTicked`, and whoever shows a notice must `settle` it, as `TaskNotices` does. The list and Today each have their own `TaskActions`.
- Work that must outlive a panel can't run in the panel's scope: its view model store is cleared on close (`rememberOwnViewModelStoreOwner`). So `TaskViewModel` sends in `NonCancellable`, and `TaskActions.sendBack` uses the screen's scope.
- The form's typed texts live in `TaskFormFields`, not in the draft. A new text field needs `writeTo`, or it isn't saved, and the `snapshotFlow` in `taskFormPanel`, or closing doesn't ask about it.
- `taskPanelsSaver` saves only the open task's id. The open form and what is over the task are not restored.
- The form sends points only where `TaskViewer.maySetPoints` allows, and `changesOf` sends only changed fields, so a member who isn't a Parent never resets points. Keep new fields to that pattern.
- Today's date is the family's, from `familyToday`, which also moves on at the family's midnight. Don't use the phone's date.
- `OPEN_ORDER`, `dueTodayOrOverdue` and `pointsToApprove` repeat server or web rules on the phone, so change them together. `dueTodayOf` feeds both Today and the count on More.
- The shell's `members-changed` reloads only the member list. `TasksModuleEntry` doesn't map it, so the cached `assignees` stay until a module switch, a permissions change or a full reload.
- `rewardEmoji` must match `packages/contracts/src/rewards/reward-emoji.ts` in emoji, order and names (`RewardEmojiContractTest`), as the server refuses an emoji outside that set.
- An older server refuses a field it doesn't know, so `NewReward.toRequest` leaves an empty `emoji` out. Do the same for a new optional field.

## Docs

- [Tasks spec](../../../../../../../../../docs/tasks/spec.md): the rules, and [On the phone](../../../../../../../../../docs/tasks/spec.md#on-the-phone).
- [Rewards spec](../../../../../../../../../docs/rewards/spec.md): points and purchases, and [On the phone](../../../../../../../../../docs/rewards/spec.md#on-the-phone).
- [Rewards docs](../../../../../../../../../docs/rewards/README.md): which Tasks decisions it was built on.
- [UI guidelines](../../../../../../../../../docs/mobile-app/ui-guidelines.md): read before changing a screen.
- [Cache and offline decision](../../../../../../../../../docs/mobile-app/decisions/0006-secure-storage-cache-offline.md): why tasks and rewards are kept in memory only.
