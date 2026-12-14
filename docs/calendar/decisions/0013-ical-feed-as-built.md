# 0013: The iCal feed as built

How the calendar's iCal feed was built: the link's token, the routes, the
file and its headers, the limits, what a log line may hold, which events go in
and what ends a link.

- **Status:** agreed, 2026-12-14, in the Calendar iCal feed task.

## Context

[0002](0002-ical-feed.md) says what the feed holds and
[0003](0003-feed-secret-link.md) how its secret lives.
[accounts 0022](../../accounts-and-access/decisions/0022-ical-feed-rate-limit.md)
sets its limits. [0008](0008-events-core-as-built.md) gives the series row, the
changed occurrence's row and the occurrence key, and
[0010](0010-birthdays-as-built.md) the virtual profile birthdays. The feed is
the first route with no session
([modules 0015](../../modules/decisions/0015-secret-link-access.md)).

## Decision

**The token.** `<public id>_<secret>`: a public id of 12 characters of
`[a-z0-9]`, then the secret, `randomBytes(32)` as base64url, 43 characters.
Only the secret's SHA-256 is stored. A fetch looks the link up by its public
id, then compares the hashes with `timingSafeEqual`. The secret has 256 bits,
so a slow hash adds nothing. `POST` answers the full address once, as `url`
and as `webcalUrl`; no later read does.

**Storage.** The table `calendar_feed_links` (migration 0040) holds one row per
member: the public id, the secret's hash, `only_taking_part`, `created_at` and
`last_fetched_at`. Making a new link replaces the member's row in one
transaction, which ends the old link at once. A fetch writes `last_fetched_at`
at most every 5 minutes.

**Routes.**

- `GET /api/v1/calendar/feed/:token`, access `secret-link`, with `.ics` after
  the token or not. Answers 404 `not-found` for an unknown, ended or malformed
  link.
- `GET`, `POST`, `PATCH` and `DELETE /api/v1/calendar/feed-link`: the caller's
  own link. `GET` says whether there is one, never its address; `POST` makes a
  new one and takes `onlyTakingPart`; `PATCH` changes only that, and the link
  stays; `DELETE` turns the feed off.
- `GET /api/v1/calendar/feed-links` lists every member's link without its
  address, and `DELETE /api/v1/calendar/feed-links/:memberId` ends one. Both
  are for admins; anyone else gets `forbidden`.

All but the feed itself need view, like the calendar's other routes.

**The file.** `text/calendar; charset=utf-8`, `content-disposition: inline;
filename="calendar.ics"`, `x-robots-tag: noindex`, `cache-control: private,
no-cache`. The ETag is the SHA-256 of the body; an `If-None-Match` that
matches answers 304 with the same validators. The same data gives the same
bytes: `DTSTAMP` and `LAST-MODIFIED` come from the event's `updated_at`, never
from now, and a profile birthday has a fixed `DTSTAMP`. The header sets
`REFRESH-INTERVAL` and `X-PUBLISHED-TTL` to one hour.

**Time zones.** Each zone an event names gets a `VTIMEZONE` from
`timezones-ical-library` 3.2.0. Its blocks are rule-based observances, so an
event that repeats with no end keeps the right offset in every year. The
library's licence is Apache-2.0; the Plan said MIT, which was wrong. A zone the
library lacks goes out with no block and the server logs a warning with the
link's public id and the zone names.

**Limits.** Kept in memory, in one process, so a restart clears them, like
`SignInThrottle` ([accounts 0019](../../accounts-and-access/decisions/0019-sign-in-rate-limits.md)).

- A wrong link counts against the caller's address: 20 a minute, then that
  address is refused for 15 minutes, valid links included.
- A valid link answers 60 fetches an hour per public id, 200 and 304 alike.
- Over either: 429 `rate-limited` with `Retry-After`.

**Logs.** The logger's `req` serializer (`platform/logger.ts`) cuts a feed path
to the public id and `…`, so no log line holds a secret. A reverse proxy in
front of the server must not keep the full path in its own access log.

**What goes in.**

- Every event the member may see, with the same view check as the screens, and
  every profile birthday. A private event reaches only its owner's feed.
- With "Only events I take part in", profile birthdays stay and hand-made
  Birthday events follow who takes part, as any event does.
- Also with that choice: a changed occurrence the member isn't in becomes an
  `EXDATE` on the series they are in; a changed occurrence they are in, of a
  series they aren't, goes in as an event of its own, since a `RECURRENCE-ID`
  with no series is read badly by phones.
- Nothing that ended more than a year ago, and no comments, reminders or
  participants.
- The feed isn't translated: a profile birthday's `SUMMARY` is English
  (`<name>'s birthday`).

**What ends a link.**

- The member's "Make a new link" and "Turn off feed", and an admin ending it.
- The member's removal (`memberRemoved`), their calendar permission set to
  none, and the calendar switched off (`accessLost`,
  [modules 0014](../../modules/decisions/0014-member-change-hooks.md)). These
  delete the row: a link ended this way stays ended when access returns, and
  the member makes a new one.
- A disabled member's link isn't ended, but answers 404 while they are
  disabled.
- **Defence in depth.** Each fetch also checks that the member exists, isn't
  disabled and that their permission isn't none, else it answers 404 as for a
  wrong link. That 404 counts against no address.

An admin whose own calendar permission is none can't end links: the routes are
under the calendar's view access.

Role defaults are static and a member can't change role, so those paths to a
permission of none don't exist yet; whoever adds one must call `accessLost`
([modules 0014](../../modules/decisions/0014-member-change-hooks.md)).

## Consequences

- A leaked link works until someone ends it; the member's new link or an admin
  ends it at once.
- Limits start again at a restart, so an address blocked for guessing gets a
  clean count.
- A phone's calendar that fetches more than once a minute, or from an address
  that guesses wrong links, waits.

## Alternatives rejected

- **Storing the secret to show it again:** a database copy would open every
  feed.
- **A slow hash such as argon2:** a 256-bit random secret can't be guessed,
  and every fetch would pay for it.
- **A list of time changes per zone, as the VTIMEZONE:** it stops at some
  year; a repeat with no end needs the rules.
- **Keeping a link after access is lost, to work again on return:** it would
  revive a secret the member may have forgotten they ever shared.
