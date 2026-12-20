# 0007: Member colours: assigned on joining, changeable, not on chat messages

A member gets the first free of eight colours when they join. They, or their
parent, may change it in the profile. It shows on avatars, calendar events,
task assignees and the member filter.

- **Status:** agreed, 2026-12-12, in [Grilling: design system: brand colours, tone, mobile-first and themes](/tasks/fdee8427-0ce5-4e58-9da9-776973b4f1d6).
  Changed 2026-12-20: besides the eight, a member may pick any colour with a
  colour picker ([Web/mobile improvements](/tasks/c8ae7b02-529e-4482-a978-a5749ec86fde)).

## Context

The calendar has a colour per member
([product 0010](../../product/decisions/0010-calendar-scope.md)), and the
profile holds it ([accounts 0013](../../accounts-and-access/decisions/0013-profile-and-avatar.md)).
not-unreachable's Avatar picks a colour from a hash of the name, so two
members can share one, and a renamed member changes colour
([gaps](../research/family-hub-gaps.md#colour-per-member)). The
[brand preview](../research/brand-preview.html#members) drew eight colours,
each passing AA in both themes.

## Decision

- **Eight colours:** red, orange, yellow, green, teal, blue, violet, pink.
  Each has a strong tone, a tint and a text tone per theme; the values are
  in the [spec](../spec.md#member-colours).
- **Assigned:** a new member gets the first colour no member uses. With
  more than eight members, colours repeat in the same order.
- **Changeable:** the member changes it in the profile. A parent changes a
  child's ([accounts 0012](../../accounts-and-access/decisions/0012-parent-manages-child.md)).
  Two members may pick the same colour.
- **Custom:** instead of one of the eight, the member may pick any colour,
  stored as `#rrggbb`. Its tint and text tone are mixed from it
  ([spec](../spec.md#member-colours)). A new member is still given one of
  the eight. The API carries it as `customColour` beside `colour`, which
  stays one of the eight, so an app released before custom colours keeps
  working and shows that one ([architecture 0006](../../architecture/decisions/0006-api-shape-and-versioning.md)).
  Choosing one of the eight clears the custom colour.
- **Where it shows:**
  - the avatar: initials in the text tone on the tint, and a ring in the
    strong tone, around a photo too;
  - calendar events: the tint, the text tone and a bar in the strong tone;
  - task assignees;
  - the member filter.
- **Not on chat messages:** a sender's message and name stay neutral, and the
  avatar beside it carries the colour
  ([0017](0017-chat-messages-in-one-column.md)).

## Reasons

- Nobody has to choose before they can start, yet a child can still pick
  "their" colour.
- A colour stored per member stays the same through renames.
- Plain messages keep chat text readable in both themes.

## Alternatives rejected

- **Chosen on joining:** one more step before the first use.
- **Assigned and fixed:** children care which colour is theirs.
- **Also colouring chat names and bubbles:** eight tints make a busy, less
  readable chat.
