# 0016: An optional family name, set by admins, never on the sign-in page

The family may have a name, such as "Kowalscy". The first admin sets it at
set-up and admins change it in Settings › Family. It shows in the app, not on
the sign-in page.

- **Status:** agreed, 2026-12-12, in [Grilling: accounts leftovers: role defaults per module, rate limits, reset-admin, the family's name](/tasks/a7230541-a728-40af-bed9-e0ad2f07ba48).

## Context

An instance holds one family ([0001](0001-one-family-per-instance.md)).
familyhub.pl names each family and lets members switch between families
([overview](../research/familyhub-overview.md)). The sign-in page is public to
anyone who finds the instance.

## Decision

- **The family name** is optional.
- **Who sets it:** the first admin at set-up
  ([accounts 0005](../../accounts-and-access/decisions/0005-first-admin.md)),
  and admins in Settings › Family, beside the
  [family time zone](../../accounts-and-access/decisions/0021-family-time-zone.md).
- **Where it shows:** the app header, the Today screen, invitation and set-up
  link pages, and invitation emails.
- **Never** on the sign-in page.
- **Without one**, the app shows "NotHomeAlone".

## Reasons

- The app feels like the family's own.
- An invited person sees which family they are joining.
- A visitor who finds the sign-in page doesn't learn the family's surname.

## Alternatives rejected

- **Also on the sign-in page:** shows the surname to anyone who finds the
  instance.
- **No family name:** every family's app reads "NotHomeAlone", and an
  invitation doesn't say whose family it is.
