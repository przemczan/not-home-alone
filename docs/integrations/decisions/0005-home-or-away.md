# 0005: Home, away or unknown, for one Home and only by each member's choice

A Parent marks one place as Home. Connections learn home, away or unknown for
members who chose to share it, and nothing more. "Everyone is out" counts only
them, and an unknown member keeps it from being true.

- **Status:** replaced by [0008](0008-places-for-connections.md), 2026-12-29. Still what runs, until the release with 0008. Settled, 2026-12-26, in [Integrations: spec, decisions and build plan](/tasks/ba5752f1-9a08-441e-8767-33df64de7fd7), on what the user agreed in the Initiative [Integrations](/work/initiatives/db4eaaee-3bcb-4dd7-aef0-283975a5d6a1). **Built.** The points marked "product choice" were accepted by the CTO in the user's place, and the user can still change them ([list](../spec.md#product-choices)).

## Context

- Agreed with the user: each member chooses, and no connection gets a position.
- A place's home icon is only a picture: several places may have it.
- A Parent decides for a Child without control of their location; a Child with
  control decides alone
  ([location 0002](../../location/decisions/0002-child-control-and-consent.md)).
- Parents share their position with nobody until they choose to
  ([location 0001](../../location/decisions/0001-family-map-and-who-shares.md)),
  and their phone then sends nothing.

## Decision

The rules are in [home-assistant.md › Home or away](../home-assistant.md#home-or-away).
In short:

- One Home, marked by a Parent. Members who share are told when it changes.
- One choice per member for all connections, off to start; location 0002 says who
  makes it for a Child, who is always told.
- It needs the member to share their location with someone (product choice).
- "Everyone is out" is true only when all who share are away. No event comes from
  someone changing their choice.

## Reasons

- Not knowing must never read as "nobody home": people switch off heating on it.
- An event caused by a choice would give the choice away.
- One choice is one thing to understand; the screen names who gets it.

## Alternatives rejected

- **Any place with the home icon:** a grandparent's house could count by accident.
- **A Home per member,** for parents who live apart: can come later. Until then
  the family picks one.
- **Counting members who don't share as home, or saying that some don't share:**
  the first makes it never true, the second tells on them.
- **Sending positions for this alone:** a second consent and a second track, as
  [location 0011](../../location/decisions/0011-reminders-at-a-place.md) has for
  reminders. Once that is built, this can use the same way.
- **A choice per connection:** more to keep up with, for no asked need.
