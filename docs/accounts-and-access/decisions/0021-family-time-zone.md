# 0021: Admins set the family time zone in Settings › Family, confirmed at set-up

The family time zone is in Settings › Family, changed by admins. The first
admin confirms it while setting up, with the server's time zone offered.

- **Status:** agreed, 2026-12-12, in [Grilling: accounts leftovers: role defaults per module, rate limits, reset-admin, the family's name](/tasks/a7230541-a728-40af-bed9-e0ad2f07ba48).

## Context

The family has one time zone, a family setting, by default the server's at
install. New events take it by default, and tasks' due times need it too
([calendar 0004](../../calendar/decisions/0004-time-zones.md)). Admins own
the instance's settings ([modules 0004](../../modules/decisions/0004-who-switches.md)).
A server such as a Raspberry Pi often runs in UTC.

## Decision

- **Where:** Settings › Family, beside the
  [family name](../../product/decisions/0016-family-name.md).
- **Who:** admins, with a recent sign-in, as for every admin change
  ([0008](0008-session-lifetimes.md)); the change is in the
  [audit log](0015-audit-log.md).
- **At set-up:** the first admin confirms it after making their account
  ([0005](0005-first-admin.md)), with the server's time zone offered.
- A change applies from then on; events keep the time zone they were saved
  with.

## Reasons

- Family settings are admins' to change.
- Asking once at set-up catches a server in UTC before due times and
  reminders come out wrong.

## Alternatives rejected

- **Settings only, never asked at set-up:** a family on a UTC server finds
  out from a reminder at the wrong hour.
- **Any Parent changes it:** a family setting outside the admins' hands.
