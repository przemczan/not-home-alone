# 0009: Places are the family's; each member picks their arrive and leave alerts

Any member with edit adds a place, and everyone in the module sees it. Each
member chooses, per place and per person who shares with them, to be told
when that person arrives, leaves, or both. Alerts follow sharing: nobody hears
about someone who doesn't share with them now, and a pause sends no alert.

- **Status:** agreed, 2026-12-19, with the user, in [Grilling: Location features for the first version](/tasks/c249b8d6-dd44-4bbd-8b6e-65f26d5ff42c).

## Context

- Places with arrive and leave alerts are in the first version
  ([0008](0008-first-version-and-later.md)).
- The server checks places from the positions phones send, the same in both
  builds; the phone runs no geofencing
  ([0003](0003-android-collection.md#decision)). A place is added by dropping
  a pin and names positions inside it
  ([0005](0005-maps-and-place-names.md#decision)).
- By default every change to a shared item needs edit, and deleting it is for
  its owner, a Parent or an admin
  ([modules 0011](../../modules/decisions/0011-edit-and-delete-default.md)).
- You see only someone who shares with you
  ([0001](0001-family-map-and-who-shares.md)); a Child with control may pause
  or stop ([0002](0002-child-control-and-consent.md)).

## Decision

**Places.**

- A place is the family's: every member with Location view or edit sees it
  on the map, in search and through links ([0008](0008-first-version-and-later.md)).
- Any member with edit adds or changes a place. Deleting it is for its
  creator, a Parent or an admin, the modules' default
  ([modules 0011](../../modules/decisions/0011-edit-and-delete-default.md)).
- There are no private places.

- **Added 2026-12-19:** a place's radius is set per place when adding it,
  150 m by default, from 50 m to 1 km. Answered by the CTO in Auto mode on [Location: complete spec and build plan](/tasks/5b201a92-bcdd-461e-86bd-896a35b4b139).

**Who gets alerts.**

- Each member chooses, per place and per person who shares with them,
  arrive, leave or both.
- Nothing is on until chosen: adding a place turns on no alerts, for its
  creator or anyone else.
- Alerts are the module's notification types, arrived and left, so quiet
  hours and each member's switches apply, and they reach the phone by push
  ([notifications 0008](../../notifications/decisions/0008-mobile-app-push.md)).

**Alerts follow sharing.**

- A member gets an alert about someone only while that person shares with
  them, including through "Share my location for a while"
  ([0008](0008-first-version-and-later.md)).
- A pause or "Not sharing" stops the alerts, and nobody gets an alert that
  someone paused.
- A Child's control changes alerts only through sharing: there is no separate
  switch for alerts about oneself.
- [0002](0002-child-control-and-consent.md)'s notification to Parents when a
  Child without control goes off is not a place alert and stays as it is.

## Reasons

- Family places, under the modules' default edit and delete, need no rule of
  their own, and a Child can add "Training" if their permission allows.
- Alerts chosen per place and person avoid a flood nobody asked for, and keep
  the choice with whoever receives them.
- Tying alerts to sharing keeps one rule for the map, history and alerts, so
  an alert never reveals what the map wouldn't.

## Alternatives rejected

- **Only Parents create places:** stricter than the modules' default for no
  gain.
- **Private places seen only by their creator:** a second kind of place the
  first version doesn't need.
- **Every Parent gets every Child's arrivals and leaves by default:** too many
  alerts, most unwanted.
- **Alerts only for the place's creator:** other members couldn't follow a
  place someone else added.
- **A Child with control switching alerts about themselves off while still
  sharing:** a second consent setting for little gain.
- **Each member seeing who gets alerts about them:** not chosen for the first
  version.
