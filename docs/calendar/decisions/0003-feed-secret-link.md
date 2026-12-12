# 0003: The feed's secret link lasts until it is replaced or ended

The feed's secret link never expires on its own. The member makes a new one
or turns the feed off; an admin, removal or losing access ends it too.

- **Status:** agreed, 2026-12-12, in [Grilling: calendar details](/tasks/37fe0ed1-ba53-4a7e-8a19-9cd7fa435b68).

## Context

The iCal feed ([0002](0002-ical-feed.md)) is read by the phone's calendar app
with no session: the secret in its link is the only key. Sessions and recent
sign-ins are in
[accounts 0008](../../accounts-and-access/decisions/0008-session-lifetimes.md);
a feed link is not a session.

## Decision

- **No expiry:** the link lasts until it is ended.
- **The secret:** at least 128 bits of randomness, stored hashed, shown once
  when it is made, compared in constant time, and never shown in full in
  server logs.
- **The member** may "Make a new link", which ends the old one at once, or
  "Turn off feed", which ends it with no new one.
- **An admin** may end any member's link.
- **It stops at once** when the member is removed, their calendar permission
  becomes none, or the calendar is switched off
  ([modules](../../modules/spec.md#switching-a-module-on-or-off)).
- A private event reaches only its owner's feed.
- The feed is the only calendar read with no session, so it needs its own
  rate limit; that is asked in
  [accounts-and-access](../../accounts-and-access/README.md#open-questions).

> Write down that the secret has at least 128 bits of randomness, is compared
> in constant time, and never shows in full in server logs. The feed endpoint
> is the only calendar read with no session, so it needs its own rate limit,
> which goes to the accounts rate-limits Grilling. (the answerer)

## Reasons

- Phone calendars subscribe once and never update the address, so an expiry
  would silently break them.
- Making a new link, turning the feed off, and the admin's action cover a
  leaked link.

## Alternatives rejected

- **A link that expires on a schedule:** the phone's calendar stops updating
  with no warning, and the member must set it up again.
- **A username and password on the feed:** many phone calendars handle it
  poorly.
