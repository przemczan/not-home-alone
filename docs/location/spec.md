# Location spec

Location is a later module for sharing where members are: a Parent sees where
the kids are on a map, in the web app and the Android app. This first version
of the spec states only what is known; open questions are in the
[README](README.md#open-questions).

## Goal

- **The need:** "I would like to know where my kids are." Parents want to see
  where their children are, and an older child may not want to be tracked
  ([Idea](/work/ideas?idea=4652d79c-789a-45c0-8c3b-ae613225b214)).
- **The outcome:** a working Location module. Members see where the kids are
  (and perhaps each other, if a decision says so) on a map in the web app and
  the Android app. The Android app shares location in the background, in both
  the Play and the F-Droid builds. Locations stay on the family's own server
  ([Geolocation Initiative](/work/initiatives/8c727aea-01c5-46c0-b4f5-b1b780f6c959)).
  Who sees whom is in [Who shares with whom](#who-shares-with-whom).
- **Out of scope** unless a decision adds it: iOS, and any third-party
  location service that would send locations off the family's server. An
  admin may opt in to a hosted map, which then sees the areas members view
  ([0005](decisions/0005-maps-and-place-names.md)).

## What other apps do

What is known so far, before the research Tasks:

- **familyhub.pl** has a Location module, switched off on the site: a family
  map, a manual "Share my location", precision levels, safe-zone alerts and
  history kept for 0–30 days
  ([familyhub.pl overview](../product/research/familyhub-overview.md#features-outside-the-initial-five)).
  Its per-member feature access includes location, so a member can be kept
  out of it ([overview › family and account model](../product/research/familyhub-overview.md#the-family-and-account-model)).
- **FamilyWall** has location with arrival and departure alerts, in its paid
  plan ([hosted apps](../product/research/other-apps-hosted.md#familywall)).
- Of the twelve family-organizer apps compared, only FamilyWall shares where
  members are, and only in its paid plan. AnyList and Todoist have only
  reminders tied to a place, six have nothing, and for three it wasn't found
  ([comparison](../product/research/other-apps-comparison.md#feature-by-app)).
  It needs a native app with background location and carries a privacy
  weight ([candidates](../product/research/other-apps-comparison.md#possible-new-modules)).
- **Dedicated family-location apps** (Life360, Google, Apple and others)
  and self-hosted trackers are compared in
  [other-apps-features.md](research/other-apps-features.md), with what is
  worth having in NotHomeAlone.

## Who shares with whom

- **The sharing model, the family map, Parents' own sharing and what edit,
  view and none mean:** [0001](decisions/0001-family-map-and-who-shares.md).
- **A Child's control of their own location, what the Child and Parents are
  told, and when it is a private item:**
  [0002](decisions/0002-child-control-and-consent.md).

## The module

Location is a module like any other: built into every release, switched on or
off by an admin for the whole instance, and meeting the
[module contract](../modules/spec.md#the-module-contract). Product planned it
as a later module, one that needs the native mobile app
([product 0012](../product/decisions/0012-later-modules.md)).

What the contract already fixes:

- **Key and name:** `location`, its name in its own translation namespace in
  English and Polish.
- **Permissions:** edit, view or none per member, with a default per role,
  Parent and Child; the module has no permissions of its own
  ([modules 0010](../modules/decisions/0010-permissions-and-role-defaults.md)).
  A Parent sets a Child's, an admin anyone else's
  ([accounts 0012](../accounts-and-access/decisions/0012-parent-manages-child.md)).
  None hides the module from that member everywhere
  ([modules 0009](../modules/decisions/0009-none-hides-the-module.md)).
- **Routes and events** in `packages/contracts`, so the Android app gets them
  from the OpenAPI file; new positions reach open screens as live updates
  ([live-updates](../live-updates/spec.md)).
- **Its own tables** with `family_id`, and its migrations
  ([architecture 0010](../architecture/decisions/0010-family-key.md)).
  Locations are in the family's database, which backups cover
  ([architecture 0009](../architecture/decisions/0009-backups-cover-files.md)),
  history included ([0006](decisions/0006-storage-and-retention.md)).
- **Member-removed handler** and **delete-data handler**: a removed member's
  locations and a switched-off module's data are dealt with as the contract
  says ([modules 0012](../modules/decisions/0012-removed-member-handler.md),
  [0006](../modules/decisions/0006-data-of-a-switched-off-module.md)).
- **Notifications**, such as arriving at a place, are notification types of
  the module, reaching the phone by UnifiedPush ([notifications 0008](../notifications/decisions/0008-mobile-app-push.md)).

The role defaults, the contract parts the module uses and the modules it
requires are in [First version](#first-version).

## Constraints from earlier decisions

- **The family's own server:** a 64-bit server with 2 GB of memory, such as a
  Raspberry Pi 4 or 5 ([architecture 0001](../architecture/decisions/0001-minimum-target-server.md)),
  with SQLite ([architecture 0002](../architecture/decisions/0002-sqlite-database.md)).
  Storing positions and serving maps must fit that budget.
- **Roles:** Parent and Child, fixed; a flatmate or grandparent is a Parent
  ([accounts 0009](../accounts-and-access/decisions/0009-roles.md)). A Parent
  runs a Child's account, but nobody, Parent or admin, reads a Child's
  private items ([accounts 0012](../accounts-and-access/decisions/0012-parent-manages-child.md)).
  When a Child's location is a private item is in
  [0002](decisions/0002-child-control-and-consent.md).
- **The Android app:** Android 8.0 (API 26) and newer
  ([mobile-app 0008](../mobile-app/decisions/0008-minimum-android-version.md)),
  in a `play` and an `fdroid` flavor. The F-Droid build contains no Google
  libraries ([mobile-app 0011](../mobile-app/decisions/0011-play-and-fdroid-flavors.md)),
  so Google Play Services' location and maps can be in the `play` flavor only
  ([F-Droid research](../mobile-app/research/f-droid.md)).
- **Offline:** today the app edits only the shopping list offline
  ([mobile-app 0017](../mobile-app/decisions/0017-loading-empty-error-offline.md));
  positions taken without a connection wait in a queue of their own
  ([0004](decisions/0004-sending-and-offline-queue.md)).
- **The web app** shows the map; it does not share the location of the
  computer it runs on unless a decision adds that.

## Android: collecting and sending

- **The location source per flavor, the foreground service, the still,
  moving and live modes, and the permission flow:**
  [0003](decisions/0003-android-collection.md).
- **The offline queue, batched uploads, retries and the queue's cap:**
  [0004](decisions/0004-sending-and-offline-queue.md).

## Maps and place names

- **Where the map comes from, the areas an admin picks, the hosted opt-in,
  the map libraries, attribution, and place names without a geocoder:**
  [0005](decisions/0005-maps-and-place-names.md).

## Storage and retention

- **The tables, how long history is kept, who deletes it, a removed member
  and a switched-off module, and backups:**
  [0006](decisions/0006-storage-and-retention.md).

## Live position and "locate now"

- **Live events to open maps, watching, and the "locate now" push:**
  [0007](decisions/0007-live-position-and-locate-now.md).

## First version

- **What ships first, what comes later and what never, the role defaults,
  Today card, search, link target, links with Chat and Calendar, settings,
  part switches and required modules:**
  [0008](decisions/0008-first-version-and-later.md).
- **Places, who adds and deletes them, who gets arrive and leave alerts, and
  how alerts follow sharing:** [0009](decisions/0009-places-and-alerts.md).

## What is not decided yet

The screens come with the [screen design Task](/tasks/8a8b518b-4d24-4fe4-b709-263c0befcbd8), and the build
Tasks once the spec is agreed.
