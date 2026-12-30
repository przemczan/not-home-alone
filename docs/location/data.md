# Location data

What the Location module stores on the server, how long history is kept, who
deletes it, and what backups hold. Every table has a non-null `family_id`,
filtered by the repositories ([architecture 0010](../architecture/decisions/0010-family-key.md)),
and its migrations run at start whether the module is on or off
([module contract](../modules/spec.md#the-module-contract)).

What the one location switch of [0012](decisions/0012-one-location-switch.md) stores is
**built**, in [With one location switch](#with-one-location-switch).

## Tables

**Positions** ([0006](decisions/0006-storage-and-retention.md#decision)):

- `location_positions`, the history: `id` (the phone's UUID, the primary key,
  so a resent position is ignored), `family_id`, `member_id`, `recorded_at`
  (when the phone took the fix), `received_at`, `latitude` and `longitude`
  (degrees, as the phone gave them), `accuracy_m`, `mode` (`still`, `moving`
  or `live`), `moving` (whether the phone was moving, also in live mode; null
  when it didn't say, [0010](decisions/0010-who-is-moving.md)) and
  `battery_percent`
  ([0008](decisions/0008-first-version-and-later.md#decision)). Index on
  (`family_id`, `member_id`, `recorded_at`).
- `location_latest`, one row per member: the same fields for their newest
  position, and `silent_at_rest` (whether the phone said it sends nothing more
  until it moves; null when it didn't say). The map and the Today card read it.
  An upload updates it only with a newer `recorded_at`.

**Sharing**, tables of their own as 0006 leaves to the build:

- `location_sharing`, one row per member who ever opened the module: paused
  until, stopped, "Decides about their own location" for a Child, when the
  one-time notice was shown, the default check-in recipients, the newest
  state the phone reported (location off, permission revoked) with when, and
  what connections may know
  ([integrations](../integrations/home-assistant.md#who-chooses)):
  `connections_may_know_when_home`, the choice, off until chosen, under the name it
  had as home or away; `connections_without_sharing_since`, from when it covers
  sending while nobody sees the member, null while it doesn't; and
  `connections_without_sharing_to_ask`, set for each yes that doesn't cover that,
  until the member was asked once. The columns of the one switch are
  [below](#with-one-location-switch).
- `location_sharing_choices`: (`member_id`, `viewer_id`) for each member a
  Parent, or a Child with control, chose to share with, and each other Child a
  Child without control chose.
- `location_temporary_shares`: "Share my location for a while": the member,
  the viewers, the start and the end (none for "until I stop").
- `location_sharing_periods`: (`member_id`, `viewer_id`, `from`, `to`), written
  whenever whom a member shares with changes, by every rule in
  [Who sees whom](spec.md#who-sees-whom); `to` is empty while it lasts. A
  change bounded in time is written whole when it is set: a temporary share
  with an end writes its period with that `to`, and a pause until a set time
  closes the open period and writes the next one from that time. No job
  closes or opens a period when its time comes. History and alerts read it,
  so a viewer sees only times the member shared with them
  ([0008](decisions/0008-first-version-and-later.md#decision)). Index on
  (`family_id`, `member_id`, `viewer_id`, `from`).

**Places** ([0009](decisions/0009-places-and-alerts.md#decision)):

- `location_places`: `id`, `family_id`, `name`, `latitude`, `longitude`,
  `radius_m` (an integer, 50–1000, 150 by default), `icon` (one of the eight
  in [places.md](places.md), `pin` by default), `created_by`,
  `created_at`, `updated_at`, and `connections_may_know`, a Parent's tick, on any
  number of places. `is_home` is no longer read: it stays so that the server before
  can start again after a rollback.
- `location_place_alerts`: (`member_id` who is told, `place_id`,
  `subject_member_id` they are told about, `on_arrive`, `on_leave`).
- `location_place_presence`: (`member_id`, `place_id`, `since`), the places a
  member is inside now, so the server tells an arrival and a leave apart.

**Reminders** ([0011](decisions/0011-reminders-at-a-place.md)):

- `location_reminders`: `id`, `member_id` (its owner), `subject_member_id` (who
  it is about), `text`, `when_it_comes`, `place_id` or `any_place_icon`,
  `repeat`, `link_module` and `link_item_id`, `status` (`set` or `came`),
  `set_at`, `last_came_at`, `not_yet_told_place_id` (an arrival or leave noticed
  late) and `deleted_at`, while it can still be restored.
- `location_own_latest` and `location_own_place_presence`, the **own track**:
  the member's newest position, with `silent_at_rest` as above, and the places they are inside by it, with no
  history. While a reminder about themselves is set and location is On, every shared
  position feeds it, and those sent for own reminders.
- `location_own_reminder_consents`: who had "Use my location for my own reminders"
  on before the one switch. Only the upgrade reads it
  ([below](#with-one-location-switch)).
- `location_reminder_phones`: per app session, whether that phone can send for
  own reminders and for connections, and whether it was last told to, each on its
  own.

**What connections are told**
([integrations 0008](../integrations/decisions/0008-places-for-connections.md#the-own-track)):

- `location_connection_latest` and `location_connection_place_presence`, the own
  track's second part: the newest position of a member who lets connections know, and
  the places they are inside by it, ticked or not. Only ticked ones are told. Shared
  positions feed it, and those sent for connections.
- `location_home_or_away_endings`: a row for each family whose admins are still to be
  told, once, that home or away ended.

**Two things may read the own track:** the member's own reminders, and what
connections are told, each only for positions taken while the member allowed that
use. No family member ever sees it, a Parent or an admin included.

- **Each use has its own two tables,** so a position sent only for reminders never
  reaches a connection, and one sent only for connections makes no reminder come.
- A position sent only for either is never written to `location_positions`,
  `location_latest` or `location_place_presence`. Whatever else needs to know where a
  member is reads those shared tables: the map, alerts and reminders about someone
  else.

**Family settings,** set by admins: history days, the map area and the hosted
map with its key ([maps.md](maps.md)).

**Size:** about 100–200 positions a member a day at the starting intervals, so
a family of five keeps a few thousand rows for 7 days, a few MB
([0006](decisions/0006-storage-and-retention.md#decision)).

## History

From [0006](decisions/0006-storage-and-retention.md#decision):

- **Kept 7 days by default.** An admin sets none (newest position only), 1, 7,
  14 or 30 days. With none, an upload updates only `location_latest`.
- **Purge:** an hourly chore deletes positions older than the setting, by
  `recorded_at`, and sharing periods that ended before it. It runs while the
  module is switched off too.
- **The newest position stays** in `location_latest` past the setting, so the
  map can say "Last seen 9 days ago", until a newer position, a deletion or
  the member's removal replaces it.
- **Late positions** older than the setting are not stored when they arrive
  from a queue.

## Reminders

- **Both parts of the own track** go at once when location is paused or turned off, and
  whenever the member's history is deleted, by them or by a Parent.
- **Its part for reminders** also goes when no reminder about themselves is set any
  more. **Its part for connections** goes when they turn that choice off, and when nothing
  allows it any more, such as On with nobody and a yes that doesn't cover that.
- **The hourly chore** deletes one-time reminders that came over 30 days ago,
  those deleted over a day ago, and the phones whose session ended. It runs
  while the module is switched off too.

## With one location switch

**Built** ([0012](decisions/0012-one-location-switch.md#the-two-tracks-stay)).

**In `location_sharing`,** beside paused until and stopped:

- `on_since`: since when location has been On. While Paused it is the end of the pause,
  and while Off it is null.
- `on_for_shares_only`: location is On only for a "Share for a while" that an older app
  started, and Off once none runs.
- `connections_may_know_since`: since when connections may know; null while they may not,
  and for a yes from before the switch.
- `stopped` is set for a new member, so they start Off. A member without a row is Off too.
  A Child without control is always On, whatever is stored.

**What the tracks take:** only positions taken since `on_since` and since their use was
chosen, also from a late upload. So nothing fills a cleared track again during a pause or
from before one. For people the sharing periods decide. When a track is cleared is under
[Reminders](#reminders). An hourly chore does it for what ends by itself, such as a "Share
for a while".

**The upgrade** works out each member's state once per family, at the server's first
start, also while the module is switched off
([every combination](decisions/0012-one-location-switch.md#what-the-update-does)):

- `location_switch_upgrades`: a row for each family still to be upgraded.
- `location_switch_notices`: what each member is still to be told, once: `news`
  (`stopped`, `paused`, `works` or `waits`), how many of their `reminders` it concerns, and
  whether it concerns `integrations`. A row goes once its notification is sent. While the
  module is switched off, the rows wait for a later start.
- `location_own_reminder_consents` is read once, for this. Its rows stay, so that the
  server before can start again after a rollback, but those of a Child without control
  are deleted. Nothing writes to it any more.

The two uses still have their own tables, and nothing of them reaches the map, history
or alerts.

## Who deletes history

- **A member** deletes their own history, all of it, the newest position
  included.
- **A Parent** deletes a Child's while the Child has no control of their own
  location; it is recorded in the audit log
  ([accounts 0015](../accounts-and-access/decisions/0015-audit-log.md)).
- **Nobody else,** admin included.
- The deletion screen says that backups keep deleted positions until newer
  backups replace them; how many are kept is
  [the admin's setting](../installation/updates-and-backups.md#backups).

## A removed member

The member-removed handler ([modules 0012](../modules/decisions/0012-removed-member-handler.md))
deletes the member's positions, their newest position, their sharing rows,
choices, temporary shares and sharing periods (as sharer and as viewer), the
alerts they chose and the alerts about them, and their place presence. A
position is personal, never a shared item kept under their name
([0006](decisions/0006-storage-and-retention.md#decision)). Places they
created are shared items: they stay, under the name marked removed.

It also deletes the reminders the member set and those about them, their own
track, what connections are told of them included, their consent, what they were
still to be told of the one switch, and what their phones reported.

## A switched-off module

Positions and places stay, hidden; the purge keeps running. The delete-data
handler deletes every Location table when an admin deletes the module's data
([modules 0006](../modules/decisions/0006-data-of-a-switched-off-module.md),
[0006](decisions/0006-storage-and-retention.md#decision)).

## Backups

- Every table is in the database, which every backup copies
  ([architecture 0009](../architecture/decisions/0009-backups-cover-files.md)),
  history included.
- A restore brings back positions older than the setting; the next purge
  deletes them.
- The map file in `<data>/maps/` is left out of backups, and so is its address
  index beside it, built again from the file
  ([maps.md](maps.md#the-map-file), [address search](maps.md#address-search)).
