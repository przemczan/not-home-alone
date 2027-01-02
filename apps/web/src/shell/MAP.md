# Web shell: module map

The frame every web surface opens in, the contract a module registers through, and what surfaces share.

## Owns

- The surface contract: `WebSurface`, `moduleAccess` and `moduleOpenWith` in `surfaces.ts`.
- The frame: `RootLayout`, `navigationFor`, the bottom bar and side bar, `ModuleGate`, `AdminGate` and `guardRedirect`.
- Live data: `LiveUpdatesProvider`, `useLiveEvent` and the app's `queryClient`.
- Slots between modules: `useItemActions`, `usePlacePicker` and `useNewEvent`, fed by `ItemActionsProvider`.
- Parts surfaces share, such as `TodayCardFrame`, `SettingsFormSection`, `ModuleLink` and the folders `profile`, `repeat` and `comments`.

## Talks to

- **`apps/web/src/surfaces.ts`**: the list of registered surfaces, in navigation order. The first three visible ones get the phone's bottom bar.
- **`apps/web/src/router.tsx`**: `createRouteTree` mounts each surface's `routes` at `/<key>` behind `ModuleGate`, and holds the platform's own routes, Settings and Account tabs included.
- **`apps/web/src/api`**: the session, modules and members queries, `LiveUpdatesClient`, and the shopping list's offline copy and outbox.
- **Home, Members, Account and Settings surfaces**: some of their pages get `surfaces` as a prop, to show what modules offer there, such as `todayCard` and `notificationSettings`.
- **Tests**: `renderApp` in `test-app.tsx` runs the whole app with a fake server and a quiet live-updates client.

## Traps

- The shell never imports a surface, and a surface never imports another. The lint rule `nothomealone/web-layers` (`tools/lint-rules/src/web-layers.ts`) fails it, so share through `shell/`, `api/` or a slot.
- `settingsScreen` on `WebSurface` is read by nothing. A module's settings page shows only because its surface has a `settings` route and a link to it, as `locationSurface` does.
- The route tree is typed by the platform's routes alone, so a literal link to a surface's path fails the type check. Surfaces type their paths as `string`, as Location's `paths.ts` does, and nothing checks those.
- `renderApp` registers no surfaces unless you pass them, so a module's page is Not found in a test until you do. Slots are empty without `ItemActionsProvider`.
- A new signed-out page goes in `publicPaths` (`guard.ts`) for access and in `standalonePaths` (`root-layout.tsx`) to drop the navigation. The two lists differ: `appSignInPath` is standalone but needs a session.
- The frame, `ModuleGate` and Today test `modules.data`, not `isSuccess`, so the offline copy still opens modules when the refetch fails (comment in `module-gate.tsx`).
- A new Settings tab needs a route under `settingsLayoutRoute`, an entry in `sections` of `settings-layout.tsx` and one in `withoutPageLayout` of `consistency.test.ts`. A page outside the layout wraps itself in `AdminGate`, as `WebhookPage` does.
- `consistency.test.ts` checks every `*-page.tsx` under `surfaces/`. It looks for `PageHeader` only in the page and in the named imports that are pages, known layouts, known headers or listed route modules, so one inside any other part fails it.
- A route component in a file not named `*-page.tsx` must be listed in `routeModulesNotNamedPage`, or in `routeFrames` for a frame, and a `<form` outside a `FormDialog` in `formsAllowed`, each with its reason.
- `queryClient` turns `refetchOnWindowFocus` off, so coming back to the tab refreshes nothing: an open screen needs a `liveQueries` entry or its own interval to hear of a change made elsewhere.
- Only types in `platformLiveEvents`, `liveQueries` or `liveHandlers` are subscribed. `useLiveEvent` alone subscribes to nothing, so its type must be in one of those three.
- A platform event refreshes the platform's own queries only through a branch in `invalidateFor` (`live-updates-provider.tsx`). A surface can act on one too, through its `liveQueries`, as `chat-surface.tsx` does.
- An item action's open dialog is held in state, so a module switched off meanwhile does not close it. The dialog must say so itself (`use-item-actions.tsx`).
- The router reads a search value as JSON when it writes back the same (`exactSearch`), so `?code=123` arrives as a number. Pages that another app opens read it with `searchText`.
- Follow a `next` or pushed link only through `safeNextPath`, because `//host` or a tab in the path can leave the app (`safe-path.ts`).
- Sign out through `useLeaveSignedOut`: it leaves the page first, then clears the queries, offline data and push. An ended session must keep the outbox, so don't clear there. Only `new-password-page.tsx` forgets first, as the guard would lead back to it.

## Docs

- [Module contract](../../../../docs/modules/spec.md#the-module-contract): what a web surface must register, and [Today cards](../../../../docs/modules/spec.md#today-cards).
- [Item actions](../../../../docs/modules/decisions/0018-item-actions-through-the-shell.md), [slots](../../../../docs/modules/decisions/0019-slots-offered-through-the-shell-and-the-platform.md) and [new event](../../../../docs/modules/decisions/0020-new-event-through-the-shell.md).
- [Live updates](../../../../docs/live-updates/spec.md#how-the-web-reacts): how the web reacts, `liveReset` included, and the offline shopping list.
- [Page layout](../../../../docs/design-system/spec.md#page-layout), [Forms](../../../../docs/design-system/spec.md#forms) and [Navigation](../../../../docs/design-system/spec.md#navigation).
- [Web app stack](../../../../docs/architecture/decisions/0005-web-app-stack.md): the layers `api`, `shell` and `surfaces`.
- [Product spec](../../../../docs/product/spec.md#languages): the UI languages.
