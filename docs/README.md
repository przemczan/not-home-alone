# NotHomeAlone docs

NotHomeAlone is a self-hosted family hub, modelled on familyhub.pl: a shopping
list, notes, chat, tasks and a calendar for a family, on its own server. These
docs are its spec and design, written before any app code.

## Destination and scope

The agreed outcome is a full spec and design for every initial feature and
cross-cutting part, every decision an ADR, and the build split into follow-up
Initiatives that cite these docs by path. The
[Initial idea Initiative](/work/initiatives/faec017a-b1a4-4b7c-8b83-e45778fab357)
in The Office did the first part; the Initiative
[NotHomeAlone: finish spec and design](/work/initiatives/eb30c590-2d94-412f-be35-43f43d5b6a83)
finished it: the spec and design are complete. The build continues in the
follow-up Initiatives listed, in order, in the [build plan](build-plan.md),
each captured as an Idea in The Office. The native mobile app is left for
later; the design only keeps it possible.

## How these docs are laid out

- **One folder per domain**, each with a `README.md` (purpose, decisions,
  research, links, open questions) and a `spec.md` (what the domain does).
- **One home per fact.** A fact lives in one file; every other file links to
  it instead of restating it.
- **Every doc opens with a 1–3 line summary** and stays under about 200 lines;
  a longer topic splits into more files.
- **Decisions are ADRs** in the domain's `decisions/` folder, named
  `NNNN-short-title.md`: context, decision, reasons, alternatives rejected.
  An ADR is immutable once agreed; a change of mind is a new ADR that
  supersedes it.
- **Research notes** go in the domain's `research/` folder. They inform
  decisions and are not the spec.
- **Indexes list files, one line each.** A domain's `README.md` lists its
  ADRs and research notes; this file lists the domains.
- **Open questions** live in their domain's `README.md`, one line each, tagged
  with the kind of decision Task that answers them: Research, Prototype,
  Grilling or Task. A question leaves the list when an ADR or the spec answers
  it, or moves to the README's **Handed to the build** section when only code
  can answer it.
- **One language:** the terms in the [glossary](product/spec.md#glossary) are
  used as written, in every doc and later in the UI, the API and the code.

## Build plan

- [build-plan.md](build-plan.md): the build in 16 parts, in order, each with its outcome, the docs it cites and what it waits for.

## Guides

- [guides](guides/README.md): step-by-step guides for a family: installing with the script or Compose, backups and restore, and reaching it with Caddy or Tailscale.

## Domains

- [product](product/README.md): vision, familyhub.pl as the model, the feature list and the glossary.
- [accounts-and-access](accounts-and-access/README.md): sign-in providers, account options, members, roles and permissions.
- [modules](modules/README.md): features as modules, switched on or off for the whole instance, and the module contract.
- [live-updates](live-updates/README.md): changes reaching every open screen without a reload.
- [notifications](notifications/README.md): the in-app list, web push, settings per type, quiet hours and reminders.
- [shopping-list](shopping-list/README.md): the shopping list module.
- [notes](notes/README.md): the notes module.
- [chat](chat/README.md): the chat module, with file and image sharing.
- [tasks](tasks/README.md): the tasks module.
- [rewards](rewards/README.md): the rewards module: points earned by doing tasks and rewards to spend them on; requires tasks.
- [calendar](calendar/README.md): the Calendar module and its events.
- [documents](documents/README.md): the Documents module: the household's papers with their files, expiry dates and reminders, built as part 15 of the build plan.
- [location](location/README.md): the Location module, sharing where members are on a map, built as part 14 of the build plan.
  - [location/spec.md](location/spec.md): the module contract, who sees whom, the features, notifications and settings.
  - [location/places.md](location/places.md): places and their arrive and leave alerts.
  - [location/reminders.md](location/reminders.md): a member's own reminders at a place, designed and not built yet.
  - [location/data.md](location/data.md): the tables, history retention and deletion, and backups.
  - [location/api.md](location/api.md): the routes and the live-update events.
  - [location/maps.md](location/maps.md): the map file, the hosted map, map libraries and place names.
  - [location/android.md](location/android.md): collecting and sending positions on Android, and "locate now".
- [integrations](integrations/README.md): a member's own assistant (MCP), Home Assistant, webhooks and an AI provider, each off until the family turns it on, designed as part 16 of the build plan.
  - [integrations/design/integrations.html](integrations/design/integrations.html): its screens for the web app and the Android app; only the web app's Settings › Integrations, for apps and the AI provider, and its "Just say it" are built.
- [architecture](architecture/README.md): stack and code architecture, from the-office's; an API a future mobile app can use.
- [design-system](design-system/README.md): the design system, from not-unreachable's, and the logo.
- [installation](installation/README.md): the install script and the helper service, like not-unreachable's.
- [mobile-app](mobile-app/README.md): the native mobile app's foundations: Kotlin Multiplatform, Compose Unstyled, the generated API client, and Play and F-Droid builds.
