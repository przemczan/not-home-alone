# 0015: The redesign direction

The redesign rebuilds the components on shadcn/ui and Radix, with Motion,
Sonner and Vaul. The tokens take shadcn/ui's names under the `nha-` prefix,
focus becomes a solid ring, corners follow one scale, every page shares one
layout with a header that never moves, and every form follows one pattern.
Ember, the tone, Geist and the sizes stay.

- **Status:** proposed, 2026-12-14, in [Design direction: visual style, tokens, page layout and form pattern](/tasks/ea1de8d4-9209-48d0-9ec5-9797fb68ab6e), for the user's approval at Review Design.
- **Mockup:** [redesign-direction.html](../research/redesign-direction.html), in light and dark, at 360px and desktop widths.

## Context

The components are a copy of not-unreachable's
([0005](0005-package-and-prefix.md)). On the screens, hover and focus are
faint, corners clip or double up, many clickable things show no pointer, and
Settings' tabs jump when a tab's description is longer than the last. Forms
open inline with full-width time fields. The redesign moves to shadcn/ui on
Radix, so the tokens must carry the names its components expect.

## Decision

### Tokens

- Every custom property carries the `nha-` prefix, the ramps included
  (`--nha-ember-500`). The semantic tokens take shadcn/ui's names, and
  Tailwind maps them without the prefix, so a copied component's
  `bg-primary` or `ring-ring` works as it is.
- Colour values are today's; only names change, except two below.

| Was | Now |
|---|---|
| `--bg` | `--nha-background` |
| `--fg-1` | `--nha-foreground` |
| `--surface` | `--nha-card` |
| `--surface-raised` | `--nha-popover`; dark is now `#181817`, the card's value, lifted by a border and a shadow |
| `--surface-sunken` | `--nha-muted` |
| `--fg-2` | `--nha-muted-foreground` |
| `--fg-3` | `--nha-subtle-foreground` |
| `--control-hover` / `--control-press` | `--nha-accent` / `--nha-accent-pressed` |
| `--primary` / `-hover` / `-press` | `--nha-primary` / `-hover` / `-pressed` |
| none | `--nha-secondary`: `#e9e9e6` light, `#262624` dark |
| `--danger` / `--danger-fg` | `--nha-destructive` / `--nha-destructive-text`, plus `-subtle` and `-border` |
| `--border` / `--border-strong` | `--nha-border` / `--nha-border-strong` |
| `--border-control` | `--nha-input` |
| `--border-focus` | `--nha-ring`, plus `--nha-ring-halo` for fields while typing |
| `--accent-fill` | `--nha-brand` |
| `--accent-subtle` / `-fg` | `--nha-brand-subtle` / `-foreground` |
| `--accent` | `--nha-indicator` |
| `--overlay` | `--nha-overlay` |
| `--member-*-fg` | `--nha-member-*-foreground`; values unchanged ([0007](0007-member-colours.md)) |

- **Ember is `brand`, `indicator` and `ring`, never `accent`:** in shadcn/ui,
  `accent` is the neutral hover fill of ghost buttons and menu items.
  Keeping Ember there would turn every hover orange.
- **Elevation:** `shadow-xs` (buttons, fields), `shadow-sm` (cards, new),
  `shadow-md` (menus, toasts, a clickable card's hover), `shadow-lg` (dialogs,
  sheets).
- **Motion:** `duration-instant` 80, `-fast` 120, `-base` 200, `-slow` 280
  and the new `-exit` 150ms; `ease-out`, `ease-in-out` and the new `ease-in`
  and `ease-sheet`; `press-scale` 0.97. Motion's springs are constants in the
  package: `snappy` (stiffness 520, damping 36) and `gentle` (320, 32).
- **Field widths:** `field-xs` 112, `-sm` 128, `-md` 176, `-lg` 272; `form-max`
  560 and `content-narrow` 720; `content-max` stays 1440.

### Corners, focus and states

- **One radius scale:** 6, 8, 12, 16, 20 and full. Controls 12, cards 16,
  dialogs and sheet tops 20, badges and avatars full. An element within 8px of
  its container's corner takes the container's radius minus the gap; one flush
  with a bordered parent takes its radius minus 1px.
- **Focus:** a solid 2px `ring` outline, 2px outside the element, on
  `:focus-visible` only; inset by 2px where a scroll container would clip it.
  Fields keep the Ember edge with a 3px halo while typing.
- **Hover** only under `@media (hover: hover)`, a pointer cursor on everything
  clickable, and `not-allowed` with 50% opacity when disabled.
- **Subtle text on state fills:** `subtle-foreground` steps up to
  `muted-foreground` on hover, pressed and selected fills.

### Layout, forms and feedback

- **Header:** under 768px, as now: the app bar with the logo, family name,
  bell and avatar ([0010](0010-family-name-screens.md)). From 768px, the bell
  and the avatar menu move into the side bar and there is no top bar. Every
  page has a one-line title, then a fixed 48px tab bar; a tab's description
  opens its content, under the tabs.
- **Forms:** a Dialog from 768px and a Vaul bottom sheet below; inline only
  for frequent one-field actions; settings on their own page. Fields are as
  wide as what they hold.
- **Feedback:** Sonner toasts in the past tense, Undo instead of a confirm for
  anything that can be undone, and a confirm dialog only for what can't.

## What changes in earlier decisions

- **[0001](0001-ember-accent.md):** the values stay; the names change as above.
- **[0002](0002-warm-plain-tone.md):** cards go from 14 to 16px, so a row
  inset 8px gets a concentric 8px corner. The radius scale replaces
  `--radius-control` and `--radius-card`, and badges become pills.
- **[0005](0005-package-and-prefix.md):** the `nha-` prefix covers every
  custom property, not only the lint rules and the theme key.
- **Focus** (not-unreachable's, kept so far): the 30% Ember halo, about 1.4:1
  against the card, becomes a solid ring of 3.9:1 in light and 4.6:1 in dark,
  above the 3:1 that WCAG 1.4.11 (non-text contrast) asks of a focus
  indicator.
- **Header** ([spec](../spec.md#header)): from 768px the bell and the avatar
  sit in the side bar, not in a top bar.

## Reasons

- shadcn/ui's names let its components be copied in without renaming, and
  keep the theme readable next to its docs.
- A solid ring is visible on every fill; the old halo was not.
- A header that never moves makes tabs feel like one page, not seven.
- A dialog or a sheet gives a form room, a clear end and one place for its
  actions; inline stays for what is done many times a day.
- Undo is faster than a confirm and as safe for what can be undone.

## Alternatives rejected

- **Keep the old names and map them in each component:** every shadcn/ui
  component would need rewriting, and the two vocabularies would drift.
- **Ember as shadcn's `accent`:** every hover fill would turn orange.
- **The description in the page header:** its length moves the tabs, which
  is the bug this fixes.
- **Full-screen pages for every form on phones:** a sheet keeps the list in
  view behind it and closes with a drag.

## For the next Tasks

- `packages/design-system/scripts/spec-values.test.ts` hard-codes
  `radius-card` 14px and the old alias names, so it changes with the tokens.
- The radius names keep their place on the scale but not their values:
  today's `rounded-xl` (12, controls) becomes `rounded-md`, and
  `rounded-2xl` (14, cards) becomes `rounded-lg` (16). Each use is remapped,
  not left to fall through.
- The scale is set step by step, not derived from `--nha-radius` as
  shadcn/ui derives it, so copied components need two changes: Card takes
  `rounded-lg` (16) instead of `rounded-xl`, and Dialog `rounded-xl` (20)
  instead of `rounded-lg`. Buttons, fields (`rounded-md`) and menu items
  (`rounded-sm`) fit as they are.
