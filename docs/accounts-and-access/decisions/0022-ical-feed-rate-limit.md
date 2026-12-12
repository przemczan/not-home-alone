# 0022: The iCal feed allows 60 fetches an hour per link; wrong links block an IP

A wrong feed link counts against its IP: 20 a minute, then that IP is blocked
for 15 minutes. A valid link answers 60 fetches an hour, then 429 with
`Retry-After`.

- **Status:** agreed, 2026-12-12, in [Grilling: accounts leftovers: role defaults per module, rate limits, reset-admin, the family's name](/tasks/a7230541-a728-40af-bed9-e0ad2f07ba48).

## Context

The calendar's iCal feed is the only calendar read with no session. Its
secret is in its link, at least 128 bits, with no expiry
([calendar 0003](../../calendar/decisions/0003-feed-secret-link.md)).
not-unreachable limits wrong share-link tokens to 20 a minute per IP, then
blocks that IP for 15 minutes. Phone calendars fetch a feed every 15 minutes
to a few hours.

## Decision

- **Wrong links:** 20 a minute per IP; past that, the IP gets 429 on the
  feed for 15 minutes.
- **A valid link:** 60 fetches an hour per link; past that, 429 with
  `Retry-After`.
- The overall per-IP API limit ([0019](0019-sign-in-rate-limits.md)) applies
  as well. Neither feed limit is a setting.

## Reasons

- Guessing a 128-bit secret is hopeless already; the IP block keeps scanning
  out of the logs and off the server.
- 60 an hour is far above any phone's polling, yet stops a leaked link from
  being fetched without end.

## Alternatives rejected

- **Only the overall per-IP limit:** 600 guesses a minute per IP, and nothing
  per link.
- **Valid links unlimited:** a leaked link can be fetched as often as anyone
  likes.
