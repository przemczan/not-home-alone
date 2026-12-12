# Other self-hosted family apps: overview

How Grocy, KitchenOwl, Mealie, Nextcloud's family apps and Homechart handle
install, accounts, feature switching and the modules NotHomeAlone plans.
Facts only, as seen on 2026-12-12; what NotHomeAlone adopts is for "Grilling: product scope".

## How this was gathered

- Public sources only: each project's site, docs and repository (README, config files, source
  files), and the Nextcloud app store. No account was made and nothing was installed.
- Release dates come from the GitHub release pages and the Nextcloud app store's public listing
  ([nc-store-api]).
- A feature is listed only when a source says so; anything not confirmed is marked "Not seen".
- Homechart was added as the one extra app: it is a self-hostable household organizer with almost
  every NotHomeAlone module and is actively released ([hc-readme]). It is not open source
  ([hc-oss]).

## Grocy

- **What:** "web-based self-hosted groceries & household management solution", "ERP beyond your
  fridge", a hobby project by one author ([grocy-readme]).
- **Maintained:** v4.7.1 released 2026-09-04; repository pushed 2026-12-09 ([grocy-site]).
- **Licence and stack:** MIT; PHP and SQLite; unpack a release, copy `config-dist.php` to
  `data/config.php`, point the web server at `public` ([grocy-readme]). Docker via the community
  LinuxServer.io image, plus a Home Assistant add-on and a Windows desktop build ([grocy-site]).
  Default login `admin`/`admin`, to be changed at once ([grocy-readme]).
- **Platforms:** responsive web app and PWA "without providing any offline usage capabilities";
  Android and Apple apps are community projects ([grocy-site]).
- **Accounts:** users created in Grocy; auth can be switched to a reverse proxy header or LDAP, or
  turned off (`DISABLE_AUTH`) ([grocy-config]). Permissions per user, set on "Manage users", some
  granular such as "Shopping list / Add items"; no named roles ([grocy-changelog], v3.0.0). One
  language per user ([grocy-readme]). One instance is one household (**Not seen:** a household concept).
- **Feature flags (standout):** `config.php` switches whole parts on or off "to have a less
  cluttered UI": stock, shopping list, recipes, chores, tasks, batteries, equipment, calendar, plus
  sub-flags such as multiple shopping lists, meal plan, chore assignments, price tracking
  ([grocy-config], [grocy-site]).
- **Shopping list:** minimum stock amounts fill the list; products grouped "by assortments" to
  follow the supermarket route; recipes add what is missing; multiple lists behind a flag
  ([grocy-site], [grocy-config]).
- **Tasks and chores:** "just another to do list", tasks with an assigned user; chores tracked by
  when last done, with optional assignments ([grocy-site], [grocy-config], [grocy-changelog]).
- **Events:** a calendar with an iCal export link secured by a secret ([grocy-config],
  [grocy-changelog]).
- **Notes, chat:** not listed.
- **Beyond:** stock with best-before dates, locations and price tracking; barcode lookup (Open Food
  Facts built in) and camera scanning in the browser; recipes with a "Due Score"; meal plan;
  equipment manuals; batteries; custom fields and lists; night mode; REST API with Swagger UI;
  custom CSS and JS ([grocy-site], [grocy-config]).
- **Standout UX:** "One hand, 3 seconds" input forms; a kiosk-style kitchen terminal on a low-cost
  device ([grocy-site]).

## KitchenOwl

- **What:** "smart self-hosted grocery list and recipe manager" ([ko-readme]).
- **Maintained:** v0.9.1 released 2026-11-30 ([ko-releases]). The README says "still in development"
  ([ko-readme]).
- **Licence and stack:** AGPL-3.0; Python backend, Flutter apps; SQLite by default, PostgreSQL
  optional ([ko-docs], [ko-adv]). Install: Docker Compose, one all-in-one container, one required
  secret (`JWT_SECRET_KEY`), one volume ([ko-docs]).
- **Platforms:** native apps on Android (Play, F-Droid), iOS, web and desktop; a Home Assistant
  integration through HACS ([ko-readme]). Partial offline support ([ko-readme]).
- **Accounts:** instance with users; each user belongs to one or more households; a household member
  is owner or admin or neither ([ko-household]). Registration is closed by default
  (`OPEN_REGISTRATION`), email is not mandatory by default, and `DISABLE_USERNAME_PASSWORD_LOGIN`
  makes OIDC the only way in ([ko-adv]).
- **OIDC:** custom provider, Google and Apple; a "sign in with OIDC" button; accounts can be linked
  afterwards in settings ([ko-oidc]).
- **Modules per household (standout):** the household record carries a planner switch and an
  expenses switch ([ko-household]).
- **Shopping list:** real-time sync between users; items have an icon and a category, categories
  have an order ([ko-readme], [ko-household]); a comma after an item name adds a
  description; Enter adds the first search hit ([ko-tips]); recipes add ingredients to the list
  ([ko-readme]).
- **Events, chat, tasks, notes:** not listed.
- **Beyond:** recipes (markdown, `@ingredient` amounts, share links), meal plan, household expenses
  with balances ([ko-readme], [ko-tips]); REST API and an optional MCP server ([ko-docs]).

## Mealie

- **What:** "self hosted recipe manager, meal planner and shopping list" ([mealie-readme]).
- **Maintained:** v3.32.0 released 2026-12-02 ([mealie-gh]).
- **Licence and stack:** AGPL-3.0; Python API and Vue frontend; Docker with SQLite (default) or
  PostgreSQL ([mealie-readme], [mealie-install]). Backups are manual: "Mealie no longer performs
  automatic backups" ([mealie-features]).
- **Platforms:** web app; 35+ languages ([mealie-readme]). **Not seen:** an official mobile app.
- **Accounts:** groups contain households; recipes, meal plans, shopping lists and integrations
  belong to a household ([mealie-features]). So one instance holds several households. Per-user
  permissions: administrator, invite, manage group, manage household, organize group data; groups
  and households can be private; public recipe links ([mealie-perms]). Sign-in by LDAP or OIDC
  ([mealie-perms]).
- **Shopping list:** several lists; items checked off; linked recipes shown with their ingredients;
  labels (aisle, store or type) with a reorder button ([mealie-features]).
- **Events:** meal plan only, with an iCal feed of the household's plan ([mealie-features]).
- **Notes, chat, tasks:** not listed; meal plan accepts a free "Note" entry ([mealie-features]).
- **Beyond:** recipe import from a URL, HTML/JSON, or AI (URL, photo, text, video); import from
  other recipe apps; categories, tags, tools, cookbooks; meal plan with per-day servings and rules
  for random picks; adding a day or the whole plan to a list; notifiers (Apprise) for recipe, list
  and meal plan events; webhooks; API ([mealie-features]).

## Nextcloud (Calendar, Deck, Talk, Notes, Contacts, Cookbook)

- **What:** a self-hosted file and groupware platform; each module here is an app inside it
  ([nc-aio]).
- **Maintained (app store, latest release):** Calendar 6.6.7 (2026-11-30), Deck 1.19.3 (2026-11-30),
  Talk 25.0.9 (2026-12-10), Notes 6.1.2 (2026-12-10), Cookbook 0.11.12 (2026-10-13)
  ([nc-store-api]). Calendar's GitHub "latest release" tag still reads v3.3.2 from 2022; the app
  store holds the current releases.
- **Licence and stack:** AGPL ([nc-cal], [nc-notes], [nc-store-api]). Official install: Nextcloud All-in-One, a Docker setup with a web interface,
  PostgreSQL, Redis, optional Talk backend with TURN, optional backups, updates from the interface
  ([nc-aio]). Apps are enabled from the app store inside the instance ([nc-cal], [nc-notes]).
- **Platforms:** web; Android and iOS clients for Talk and Notes ([nc-talk], [nc-notes]); Deck has
  Android and iOS apps ([nc-deck]).
- **Accounts:** accounts, groups, group admins and storage quotas; calendars can be shared with
  users, groups or federated servers ([nc-users], [nc-cal-docs]). One instance, no household concept
  (**Not seen:** one). Sign-in by OIDC and LDAP is a separate admin topic (**Not checked**).
- **Calendar (events):** events with attendees, free/busy, reminders by browser and email,
  attachments, Talk room per event, appointment booking, tasks and Deck cards with due dates shown
  in it, WebCal and iCal subscriptions, CalDAV via the c-dav library ([nc-cal], [nc-cal-docs]).
- **Deck (tasks):** kanban boards of cards with labels, markdown notes, attachments, comments,
  activity stream, sharing with "team, friends or family" ([nc-deck]).
- **Talk (chat):** text chat with file sharing and mentions; private, group and public calls; screen
  sharing; chats with users on other servers; bridge to other chat apps with Matterbridge
  ([nc-talk]).
- **Notes:** markdown notes with categories and favourites, saved as files, with a REST API and
  mobile apps ([nc-notes]).
- **Contacts:** address books synced from devices and shared; birthdays sync to Calendar
  ([nc-contacts]). **Cookbook:** recipes imported from a recipe's URL ([nc-cookbook]).
- **Standout:** each app is added or removed per instance from inside the product; the pieces link
  to each other (Calendar shows Deck cards, Talk rooms attach to events) ([nc-cal], [nc-talk]).

## Homechart (added)

- **What:** "web-based platform for organizing and managing your household": calendar, tasks,
  shopping, meals, budget, inventory, rewards, notes, contacts, health, secrets ([hc-readme],
  [hc-pricing], [hc-site]).
- **Maintained:** release notes v2026.11 dated 2026-11-10; repository pushed 2026-11-15; "at least
  monthly releases" ([hc-readme], [hc-selfhost]).
- **Licence and stack:** not open source: the maker states its "products are not open source"
  ([hc-oss]). Self-hosted needs the Go server (1 CPU, 512 MB) plus PostgreSQL 16, as binaries or
  containers ([hc-selfhost]).
- **Platforms:** web, plus App Store and Play Store apps that work with self-hosted instances;
  client and server should stay within about 3 months of each other ([hc-selfhost]).
- **Plans (cloud or self-hosted):** "Personal" is free (calendar, contacts, health, notes, to-dos,
  secrets, shopping); "Household" is paid (budget, cooking and meals, inventory, rewards, accounts
  for everyone, SSO) ([hc-pricing]). Using households "requires a subscription, even for self-hosted
  users", linked to Homechart Cloud ([hc-selfhost]).
- **Accounts:** household members with a permission per component (Edit, View, None), applied to the
  member first and then to the sign-in session; "granular permissions for kids" ([hc-perms],
  [hc-site]). SSO with outside identity providers; Homechart acting as an OpenID Connect provider is
  announced for the future ([hc-sso]).
- **Shopping list:** personal or household lists; a "Pick Up" list of things to buy now, filtered by
  store; categories (aisles or departments) sort items by matching the item name; items can carry a
  price and a list can link to a budget category ([hc-shop]).
- **Tasks:** projects, sub-tasks, due date and time, recurrence (fixed or from completion),
  templates (e.g. a packing list) ([hc-plan]).
- **Events:** several calendars incl. iCalendar feeds (refresh every hour), several reminders per
  event, export as an iCalendar feed or by CalDAV, auto-refresh view for a tablet or kiosk with
  limited session permissions ([hc-cal]).
- **Beyond:** meal plan with a chef who is notified, recipes, "Surprise Me"; reward cards with
  senders and recipients ([hc-cook], [hc-reward]).
- **Notes, chat:** notes yes ([hc-pricing]); chat not listed.

## Sources

[grocy-readme]: https://github.com/grocy/grocy/blob/master/README.md
[grocy-site]: https://grocy.info/
[grocy-config]: https://github.com/grocy/grocy/blob/master/config-dist.php
[grocy-changelog]: https://grocy.info/changelog
[ko-readme]: https://github.com/TomBursch/kitchenowl/blob/main/README.md
[ko-releases]: https://github.com/TomBursch/kitchenowl/releases
[ko-docs]: https://docs.kitchenowl.org/latest/self-hosting/
[ko-adv]: https://github.com/TomBursch/kitchenowl/blob/main/docs/docs/self-hosting/advanced.md
[ko-oidc]: https://github.com/TomBursch/kitchenowl/blob/main/docs/docs/self-hosting/oidc.md
[ko-tips]: https://github.com/TomBursch/kitchenowl/blob/main/docs/docs/Tips-%26-Tricks/index.md
[ko-household]: https://github.com/TomBursch/kitchenowl/blob/main/backend/app/models/household.py
[mealie-readme]: https://github.com/mealie-recipes/mealie/blob/mealie-next/README.md
[mealie-gh]: https://github.com/mealie-recipes/mealie/releases
[mealie-features]: https://github.com/mealie-recipes/mealie/blob/mealie-next/docs/docs/documentation/getting-started/features.md
[mealie-install]: https://github.com/mealie-recipes/mealie/blob/mealie-next/docs/docs/documentation/getting-started/installation/installation-checklist.md
[mealie-perms]: https://github.com/mealie-recipes/mealie/blob/mealie-next/docs/docs/documentation/getting-started/usage/permissions-and-public-access.md
[nc-store-api]: https://apps.nextcloud.com/api/v1/apps.json
[nc-aio]: https://github.com/nextcloud/all-in-one
[nc-cal]: https://github.com/nextcloud/calendar
[nc-deck]: https://github.com/nextcloud/deck
[nc-talk]: https://github.com/nextcloud/spreed
[nc-notes]: https://github.com/nextcloud/notes
[nc-contacts]: https://github.com/nextcloud/contacts
[nc-cookbook]: https://github.com/nextcloud/cookbook
[nc-users]: https://docs.nextcloud.com/server/latest/admin_manual/configuration_user/user_configuration.html
[nc-cal-docs]: https://docs.nextcloud.com/server/latest/user_manual/en/groupware/calendar.html
[hc-site]: https://homechart.app/
[hc-pricing]: https://homechart.app/pricing/
[hc-readme]: https://github.com/candiddev/homechart
[hc-oss]: https://candid.dev/open-source
[hc-selfhost]: https://homechart.app/docs/guides/get-homechart/self-hosted/
[hc-perms]: https://homechart.app/docs/guides/permissions/
[hc-sso]: https://homechart.app/docs/guides/sso/
[hc-shop]: https://homechart.app/docs/guides/shop/
[hc-plan]: https://homechart.app/docs/guides/plan/
[hc-cal]: https://homechart.app/docs/guides/calendar/
[hc-cook]: https://homechart.app/docs/guides/cook/
[hc-reward]: https://homechart.app/docs/guides/reward/
