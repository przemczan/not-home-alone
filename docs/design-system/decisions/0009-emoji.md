# 0009: Emoji in what members write and in chat reactions, not in the app's own text

Members may use emoji anywhere they write, and chat reactions are emoji. The
app's own text and labels carry none.

- **Status:** agreed, 2026-12-12, in [Grilling: design system: brand colours, tone, mobile-first and themes](/tasks/fdee8427-0ce5-4e58-9da9-776973b4f1d6).

## Context

not-unreachable's writing rules say "no emoji"
([inventory](../research/not-unreachable-design-system.md#writing-rules)).
Chat has reactions ([product 0008](../../product/decisions/0008-chat-scope.md)),
and familyhub.pl offers 24 emoji reactions
([gaps](../research/family-hub-gaps.md#chat)). Nothing may load from a CDN.

## Decision

- **Members' content:** emoji are allowed anywhere members write: messages,
  notes, titles and names.
- **Chat reactions are emoji:** a row of six quick reactions, plus a fuller
  set behind a "more" button.
- **A reward may have an emoji**, which a Parent picks from a fixed set of 24
  ([Rewards](../../rewards/spec.md)).
- **Drawn by the device's own emoji font.** No emoji images or fonts ship
  with the app.
- **The app's own text and labels carry no emoji:** buttons, empty states,
  toasts, errors and notifications. Icons come from the design system's
  icon set.

## Reasons

- Families expect emoji reactions, and they are a decided chat feature.
- Keeping emoji out of the app's text keeps translations clean, keeps screen
  readers quiet, and matches the tone ([0002](0002-warm-plain-tone.md)).
- The system font costs nothing to download, and members see the emoji they
  know from their own phones.

## Alternatives rejected

- **Emoji in the app's own text too:** playful, but it wears thin and reads
  oddly in a screen reader.
- **Icon reactions only, no emoji:** unlike every chat a family knows.
