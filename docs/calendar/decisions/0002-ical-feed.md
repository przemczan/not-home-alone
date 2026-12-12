# 0002: The iCal feed holds what its member may see

A member's iCal feed holds every event they may see, or only the events they
take part in, by their choice.

- **Status:** agreed, 2026-12-12, in [Grilling: calendar details](/tasks/37fe0ed1-ba53-4a7e-8a19-9cd7fa435b68).

## Context

Each member has a read-only iCal feed link for the phone's own calendar
([product 0010](../../product/decisions/0010-calendar-scope.md)). A member
sees shared events and their own private ones
([0006](0006-edit-and-delete.md),
[accounts 0011](../../accounts-and-access/decisions/0011-permissions-and-item-ownership.md)).
How the link is renewed is in [0003](0003-feed-secret-link.md).

## Decision

- The feed holds **every event the member may see**: shared events, their
  own private ones, and birthdays ([0001](0001-birthdays.md)).
- The feed's settings offer **"All events"** (the default) or **"Only events
  I take part in"**.
- Repeating events go as repeat rules; each event carries its time zone
  ([0004](0004-time-zones.md)).
- Comments are left out. Past events are kept 1 year back.
- The feed uses the same view check as the screens: a member never gets an
  event in the feed that they couldn't open in the app.

> The feed builds on the same view check as the screens, so a member never
> gets an event in the feed that they couldn't open in the app. (the answerer)

## Reasons

- A Parent wants the whole family on their phone, a teenager only their own;
  one switch covers both without a second feed.
- One view check for screens and feed means the feed can't leak an event.

## Alternatives rejected

- **Every event, with no choice:** a member who wants only their own events
  gets the whole family's.
- **Only events the member takes part in:** a Parent can't see the family's
  plans on their phone.
