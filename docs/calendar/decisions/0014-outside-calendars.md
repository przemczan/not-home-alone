# 0014: Outside calendars by iCal link

How the family subscribes to another service's calendar: who sees and changes
it, how its file is fetched and read, what is stored, how it stays up to date
and what the API answers.

- **Status:** agreed, 2026-12-24, in [Calendar: subscribe to outside calendars by link (server and API)](/tasks/41a81d2c-8a3d-432f-9017-2dc1b97770cc).
  The screens follow for the [web](/tasks/23a182ae-b98e-4b2b-af29-5d49632829af)
  and [Android](/tasks/4d4ee2a3-2d60-4909-81ca-5e672114232b).

## Context

Until now the calendar only sent events out, through each member's feed
([0002](0002-ical-feed.md)). Families want school, work, sports and public
holidays in it too, which these services publish as iCal links. Three things
make this risky: the server fetches an address a member typed, the link is
often a secret, and the file is a stranger's. CalDAV and two-way sync are not
part of it ([product 0010](../../product/decisions/0010-calendar-scope.md)).

## Decision

### Who may do what

- A member with edit adds a calendar, shared with the family or private to
  them; a family has at most 20. A private one and its events are its owner's
  alone, never a Parent's or an admin's. Sharing one is for good, as for
  events ([0006](0006-edit-and-delete.md)).
- On a shared one, any member with edit changes the name and colour and
  refreshes it. Only its owner replaces the link, as the link is theirs; once
  they have left the family, a Parent or an admin may too. Its owner, a Parent
  or an admin removes it.
- Hiding is each member's own choice and needs only view.
- Outside events are only shown: no reminders, comments, search, links,
  sending to chat or feed. They have a table of their own, never
  `calendar_events`, so nothing else in the module can reach them.

### Fetching

`platform/outgoing-requests/` holds the address check and the pinned lookup,
shared with web push, and a GET that answers a body.

- **Links:** https on its default port, with `webcal://` read as `https://`,
  and no user name or password.
- **Addresses:** the host is resolved, every address must be public, and the
  connection is pinned to those checked, so a second DNS answer can't change
  them.
- **Redirects:** at most 5, each with the full check. The validators are never
  sent to another host.
- **Limits:** 30 seconds for the whole fetch, redirects included, and 5 MB
  (5 × 1024 × 1024 bytes), counted while decompressing.
- **The home network** is refused by default. An admin lists hosts in
  `CALENDAR_HOME_NETWORK_HOSTS` as `host` or `host:port`. A listed host may
  have a private address and use http; without a port, only 443 and 80 are
  allowed. A redirect's target needs its own entry. Link-local, unspecified
  and multicast addresses are refused even then, as a cloud's metadata service
  is at one. A host listed with a port may still be fetched on https 443, as
  any host may, but only at a public address.
- A TLS certificate that isn't valid comes back as `unreachable`.

### The link

It is sealed with a key of the module's own and the calendar's id as its
context, through `ModulePlatform.seals`. No answer holds it, not even its
owner's; changing it means pasting a new one. A log line has the calendar's id
and an error code only, never the URL, a redirect's address or the raw error,
which may name the host.

### Reading the file

- **In a worker thread** started for each file and ended with it, one at a time
  for the whole server. It is stopped after 30 seconds. Its heap is capped at
  256 MB, plus 32 MB for young objects, but buffers aren't counted, so the
  byte limit comes first. It gets none of the server's settings and never
  opens the database. The memory it takes is in
  [architecture 0019](../../architecture/decisions/0019-memory-baseline.md#outside-calendars-measured-on-the-built-server).
- **`ical.js` only parses.** Repeats go through `rrule-temporal` on the wall
  clock ([0007](0007-recurrence-library.md)), with RDATE, EXDATE,
  RECURRENCE-ID and cancelled events applied. Our own repeats keep their own
  code, unchanged.
- **Skipped events:** one with a rule other than daily, weekly, monthly or
  yearly, with a zone that can't be resolved, or that can't be read is left
  out and counted. The API gives the count.
- **Time zones:** an IANA name as it is, a Windows name mapped to IANA, else
  the file's own VTIMEZONE offsets for each occurrence. A time with no zone is
  in the family's. Nothing falls back to UTC silently.
- **Endless events:** a file may end one on 9999-12-31 or later. Times are cut to
  the years 1 to 9999, the ones the API can write.
- **Limits:** 5,000 events and 20,000 occurrences. Over one, the refresh fails
  with its own error rather than showing part of a calendar.

### Storage

Occurrences are stored, not rules, so no request ever works out a stranger's
rule. Every index starts with `family_id`.

| Table | Holds |
| --- | --- |
| `calendar_outside_calendars` | owner, private, name, colour, the sealed link, the file's ETag and Last-Modified, the last attempt, update, expansion and the zone it used, the last error, how many events were skipped |
| `calendar_outside_occurrences` | the calendar, title, place, description, all day, start and end; texts are cut to the calendar's own limits |
| `calendar_outside_hidden` | who hides which calendar |

A good refresh replaces a calendar's rows in one transaction. A failed one
leaves them, so the last good copy stays; so does replacing a link, until the
new link's first good refresh.

**Range:** the list cuts at exactly 1 year back and 2 years ahead of today.
Occurrences are worked out for 32 days more, and a file is read again once that
is over 30 days old, changed or not, so the range never shrinks in between.

### Refreshing

- An hourly chore, "Refresh now" and the first fetch after adding or replacing
  a link share one queue, which handles one calendar at a time.
- The chore picks calendars last tried at least 55 minutes ago, the oldest
  first, so a restart doesn't fetch everything again. It is a little under an
  hour, so that a calendar isn't left for the next round.
- Nothing is fetched while the calendar is off, nor a private calendar whose
  owner has lost access, until it returns.
- `If-None-Match` and `If-Modified-Since` are sent, except when the
  occurrences are over 30 days old or the family's time zone has changed.
- "Refresh now" needs edit and allows 2 a minute and 10 an hour for each
  calendar. Asking while a refresh is waiting or running doesn't count.

### The API

- Under `/api/v1/calendar/outside-calendars`: list, add, change, remove, share,
  refresh, and hide or show. The list gives when each was last updated, its
  error code, how many events were skipped and whether a refresh is under way.
- `listCalendarOccurrences?outside=true` adds occurrences of the kind
  `outside`, each with its `calendarId`. Without it the answer is as before,
  because installed Android apps fail on a kind they don't know. With
  `takingPart` it adds none.
- One live event, with the calendar's id, says that a calendar or its events
  changed. A private one's goes to its owner, and hiding to that member alone.
  It is also sent when a refresh ends, changed or not, so that a screen can
  stop showing it as refreshing.

### When things go

- **Member removed:** their private calendars and hidden choices are deleted;
  their shared calendars stay.
- **Calendar data deleted:** all of it is deleted.

## Known gaps

- A changed occurrence that can't be read counts as skipped, but its series
  still shows it at the original time.
- Unrelated events that share one UID show as one of them.
- Each occurrence's row repeats its event's texts, so a file made for it can
  take tens of MB of the database.
- A calendar of public holidays that lists more than 5,000 events, over many
  years, is refused, as the limit counts the whole file.

## Alternatives rejected

- **Store the rules and work them out on each request,** as for our own events:
  a rule made to be slow would hold up every request.
- **Parse on the main thread:** `ical.js` is synchronous, so a large file would
  stop the server meanwhile.
- **A pool of workers:** it would keep its memory between files on a 2 GB
  server, for work done about once an hour.
- **Allow the home network to every member:** any member with edit could then
  make the server reach the router or other devices.
- **Always add outside events to the list:** installed Android apps would fail.
- **Cut a calendar off at a limit:** the family couldn't tell what is missing.
