# 0003: Ten fixed categories; a family can't add its own yet

Every document has one category from a fixed list, translated like the rest of
the app. A family's own categories come later, if they turn out to be needed.

- **Status:** settled, 2026-12-24, in [Documents: spec, decisions and build plan](/tasks/346abb24-3ffa-4d9b-bfd2-5b4dd11322b2), which asked for it to be settled in the spec. Not yet confirmed by the user.

## Context

Categories group the list and are searched. Tasks and the calendar have fixed
categories too.

## Decision

- The list is in the [spec](../spec.md#categories): warranties and receipts,
  insurance, car, home, passports and IDs, health, money and taxes, contracts,
  school and work, and other.
- Exactly one per document; Other unless picked.
- Stored by key, never by name, so own categories can be added later beside
  them.

## Reasons

- Fixed ones have a name in both languages, and an icon.
- Own ones need a screen to manage them, a rule for who may, and one for what
  happens to the documents of a deleted one. Other, the title and search cover
  the odd paper until then.
- An own category's name would also show to everyone, even when it was made
  for a private document.

## Alternatives rejected

- **Own categories now:** the cost above, before anyone has missed one.
- **Several per document, as tags:** more to fill in on every paper. A car's
  insurance is found under Car or by typing "insurance".
