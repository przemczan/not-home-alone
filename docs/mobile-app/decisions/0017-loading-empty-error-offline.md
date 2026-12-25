# 0017: Loading, empty, error and offline states

While content loads the app shows skeletons. An empty list gets one message
and one action. Errors keep any cached content on screen. Offline is said
once, in a banner: the shopping list stays editable and the other modules
are read-only from cache.

- **Status:** agreed, 2026-12-15, in [Design the native mobile app](/tasks/373c3cd2-48f6-4887-968c-1208d593e9c8), with the design approved at its Review Design gate. That design page was retired and is in git history; [new-design.html](../design/new-design.html) draws the screens now. The banners, the empty state's button and the floating action button are superseded by [0027](0027-one-dock-on-every-screen.md), and the skeletons and the rule against a spinner on a screen by [0034](0034-calm-motion-and-loading.md). Amended 2026-12-23, in [Move Members and the admin screens to the new design](/tasks/9f728f7a-5b42-43cd-a7bd-34ab24ee0517): the screen for no permission says whom to ask.

## Context

The phone keeps an offline copy and an outbox only for the shopping list,
as the web does
([0006](0006-secure-storage-cache-offline.md),
[live-updates 0007](../../live-updates/decisions/0007-shopping-list-offline-queue.md)).
Other screens have the last loaded data in memory or the HTTP cache. Modules
can be switched off, and some actions are for Parents or admins only
([modules spec](../../modules/spec.md),
[accounts-and-access spec](../../accounts-and-access/spec.md)). The
design's [States](../design/new-design.html#states) section draws them on
real screens.

## Decision

- **Loading:**
  - A screen with nothing yet shows a skeleton shaped like its content.
  - A spinner shows only inside a button or the pull-to-refresh handle.
    There is no full-screen spinner, except while finishing sign-in.
- **Refreshing:**
  - Pull to refresh on every list root.
  - Live updates keep screens current, so a pull is rarely needed and never
    required.
- **Empty:** an icon, a title, one line of what goes here, and the one action
  that fills it.
  - A list that has never had anything shows its action as a centred button
    and hides the floating action button.
  - A list that was emptied keeps the floating action button, and the
    message celebrates when that is earned ("All done").
- **Errors:**
  - With nothing cached: what failed, why, and "Try again".
  - With cached content: the content stays, with a banner under the top bar
    saying when it was loaded, and "Try again".
  - A failed action says so where it happened, in an alert or on the item.
    A snackbar is only for an error that can be retried with one word.
- **Offline:**
  - One banner under the top bar: "Offline", and since when the content
    dates.
  - **Shopping list:** fully editable. Changes go to the outbox, show as
    waiting (a dashed checkbox) and are sent when back online, with a
    snackbar.
  - **Every other module:** read-only from cache. The floating action button
    and edit actions show as disabled. Tapping one explains why in a
    snackbar.
  - Sign out warns when the outbox isn't empty.
- **Reversible actions** confirm with an Undo snackbar.
  Irreversible ones ask in a dialog that names the act
  ([0015](0015-sheets-and-dialogs.md)).
- **Switched off:**
  - A switched-off module leaves the bar and More.
  - A link into it (from a notification, say) shows "{{module}} is switched
    off" with "Go to Today".
- **No permission:** "Not open to you", whom to ask (an admin by name
  when the member can know it, or a Parent), and a way back.
  Actions a member can't take aren't shown in the first place, so this
  screen is only reached by a link.

## Reasons

- Skeletons keep the layout still, so the screen doesn't jump when data
  arrives.
- Cached content is more useful than an error screen, as long as its age is
  shown.
- The shopping list is the one module used in a shop with no signal, and the
  web already queues it. The other modules' writes need the server's checks.
- One banner instead of an error on every action keeps "offline" calm.

## Alternatives rejected

- **Full-screen spinners:** blank screens that feel slower than they are.
- **Offline editing in every module:** needs merge rules for notes, tasks
  and events that the server doesn't have. That is a later decision per
  module.
- **Hiding cached content on error:** throws away what the family can still
  use.
