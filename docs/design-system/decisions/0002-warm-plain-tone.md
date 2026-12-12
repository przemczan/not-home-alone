# 0002: A warm, plain tone and softer corners

The app speaks in friendly, plain sentences, with one exclamation mark kept
for a child's "Done!", and has softer corners than not-unreachable's. Geist
stays.

- **Status:** agreed, 2026-12-12, in [Grilling: design system: brand colours, tone, mobile-first and themes](/tasks/fdee8427-0ce5-4e58-9da9-776973b4f1d6).

## Context

not-unreachable's writing rules are neutral and dry: sentence case, verb +
object buttons, confirm titles as questions, past-tense toasts, no emoji,
no exclamation marks
([inventory](../research/not-unreachable-design-system.md#writing-rules)).
Its corners are 6–8px. Children and grandparents use a family hub too. The
[brand preview](../research/brand-preview.html#tone) set five moments side
by side in three voices.

## Decision

- **Voice:** warm and plain. Full, friendly sentences that say what happened
  and what to do next, such as "Nothing to buy yet. Add the first item and
  everyone sees it at once."
- not-unreachable's rules otherwise carry over: sentence case, verb + object
  buttons, confirm titles as questions, past-tense toasts.
- **Exclamation marks:** none, except the "Done!" a child sees on finishing
  a task.
- **Emoji** in the app's own text: none ([0009](0009-emoji.md)).
- **Corners:** `--radius-control` 12px and `--radius-card` 14px. Sheets and
  dialogs on phones get 20px top corners.
- **Font:** Geist and Geist Mono, self-hosted, as in not-unreachable.

## Reasons

- Children and grandparents read the app, so it should be kind and clear.
- Adults use it every day in the shop, where cheering soon grates.
- Softer corners make it feel homely without changing any component's shape.

## Alternatives rejected

- **Playful:** exclamations, cheering, emoji and a rounder font. It wears
  thin with daily use and makes every translation harder.
- **Neutral, as not-unreachable:** reads as an admin tool, not a home.
