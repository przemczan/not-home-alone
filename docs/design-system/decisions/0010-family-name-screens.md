# 0010: The family name in the header, Settings › Family and set-up

The header shows the family name beside the logo. Settings › Family is one
page with the name and the time zone, and set-up asks both on one step.

- **Status:** agreed, 2026-12-12, in [Grilling: design system: brand colours, tone, mobile-first and themes](/tasks/fdee8427-0ce5-4e58-9da9-776973b4f1d6).
- **Changed by:** [0018](0018-two-tone-logo.md), for the web app: without a family name the header shows the full logo.

## Context

The family name is optional, set by the first admin at set-up and changed by
admins in Settings › Family. It shows in the header and on Today, never on
the sign-in page ([product 0016](../../product/decisions/0016-family-name.md)).
The family time zone is set in the same place
([accounts 0021](../../accounts-and-access/decisions/0021-family-time-zone.md)).
The [brand preview](../research/brand-preview.html#family) drew the screens.

## Decision

- **Header:** the logo, then the family name ("Kowalscy"). Without a family
  name it shows "NotHomeAlone". The member's avatar is on the right.
- **Today:** the date, then a greeting to the member by display name ("Good
  afternoon, Anna"), then the day's cards.
- **Settings › Family** (admins): one page with **Family name** (optional,
  with the hint that it never shows on the sign-in page) and **Time zone**,
  and one "Save changes" button.
- **Set-up:** one **"Your family"** step for the first admin, with the
  family name (optional) and the time zone, taken from the device and
  marked "Check it is your home's". It says both can be changed later in
  Settings › Family.

## Reasons

- The header is where the app feels like the family's own.
- Both settings are about the family and set once, so one page and one step
  are enough.

## Alternatives rejected

- **The header always shows "NotHomeAlone", and the family name only on
  Today:** loses the "our own app" feeling on every other screen.
- **Separate set-up steps for the name and the time zone:** one more step
  for two fields.
