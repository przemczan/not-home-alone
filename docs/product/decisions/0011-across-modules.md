# 0011: Across modules: Today screen, notifications, app install, offline

What every module shares: a "Today" home screen, notifications, an app to
install from the browser, and offline use for the shopping list only.

- **Status:** agreed, 2026-12-12, in [Grilling: product scope](/tasks/d47f6b64-016d-453b-85dc-2bd5eea22390).

## Context

familyhub.pl has a "Today at a glance" dashboard, a notifications centre with
push, an installable web app, and offline use in every module; it also has
ads, paid plans, a blog, public profile pages and an admin panel for the site's owner
([overview](../research/familyhub-overview.md)).

## Decision

**Now**

- A **Today** screen as the home screen: today's events, tasks due and items
  to buy, from the modules that are switched on.
- Notifications in the app and by web push, with settings per type and quiet
  hours.
- The web app can be installed on a phone or a computer from the browser (a PWA).
- The shopping list works **offline**: it shows its last state, and ticks and
  new items sync when the signal returns. The other modules need a connection.

**Later**

- Offline use in every module.

**Out**

- Ads, paid plans and limits, the blog, public profile pages, and familyhub.pl's
  admin panel for the site's owner.

## Reasons

- The shop with poor signal is where offline matters most; offline sync for
  every module is costly and can follow.
- A family's own server has no customers to sell to, so the shared-service
  parts have no use.

## Alternatives rejected

- **Offline in every module now, as familyhub.pl:** the most costly part of
  live updates, for modules used mostly at home.
- **No offline now:** fails the main use of the shopping list.
