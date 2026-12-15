# 0003: One token source for `tokens.css` and the Kotlin theme

`packages/design-system/tokens/tokens.json` stays the one source of the design
tokens. The script that writes `tokens.css` also writes the phone's Kotlin
theme, committed, and `tokens:check` fails when either output drifts.

- **Status:** agreed, 2026-12-15, in [Decide the mobile app's foundations](/tasks/784ff341-ee72-498d-b0ae-94b2d78012eb).

## Context

The web's tokens live in `tokens.json`. `scripts/token-source.ts` reads it and
`scripts/build-tokens.ts` writes the committed `src/tokens.css`,
`src/theme.css` and the README's token reference; `pnpm tokens:check`
(`build-tokens.ts --check`, also run by a Vitest test) fails when one of them
differs. `theme-mapping.ts` says, for every token, how it reaches Tailwind,
and throws on a token no mapping covers. Two hand-kept copies of the palette
would drift the first time either side changes a colour. The phone's theme is
Unstyled's typed theme ([0002](0002-compose-unstyled-components.md)).

## Decision

- **One source:** `packages/design-system/tokens/tokens.json` holds every
  token for both platforms. Nothing in `apps/mobile` defines a colour, size,
  radius or type style by hand.
- **One generator:** `build-tokens.ts` writes a fourth output,
  `apps/mobile/shared/src/commonMain/kotlin/…/theme/Tokens.kt`, with the
  same header as the CSS ("Generated … Edit those, then run `pnpm tokens`").
  It is committed, like `tokens.css`.
- **What it holds:**
  - colours as `Color`, in a light and a dark object built from the themed
    values (`{ light, dark }`), aliases resolved;
  - spacing, radius and border width as `Dp`, font sizes and letter spacing
    as `Sp`, line heights as multipliers, weights as `FontWeight`;
  - each type style as a `TextStyle` on the Geist families, whose font files
    are copied from the design system into `composeResources/font/` by the
    same script;
  - durations in milliseconds and easings as `CubicBezierEasing`.
- **A mapping per token:** a `kotlin-mapping.ts` beside `theme-mapping.ts`
  says how each token reaches Kotlin or why it doesn't (z-index, CSS-only
  shadows), and throws on a token it doesn't cover. A new token can't miss
  the phone by accident.
- **Units:** a CSS `px` is a `dp` (and an `sp` for text); `rem` is 16 px,
  so 16 px body text is 16 sp.
- **Drift check:** `pnpm tokens:check` and its Vitest test cover the Kotlin
  file as they cover the CSS: either output differing from what the script
  would write fails, and `pnpm test` runs it on every machine, no JDK needed.
  The generated file is formatted as ktlint expects, so `mobile:check`
  ([0001](0001-kmp-project-layout.md)) passes on it unchanged.

## Reasons

- One generator over one source is the only arrangement where web and phone
  can't drift; the check makes a hand edit fail.
- It extends the pipeline the design system already runs, with the same
  command, header and check, rather than adding a second tool.
- The explicit mapping, like `theme-mapping.ts`, forces a decision per token
  instead of silently dropping one.
- Generating in Node keeps the check in `pnpm test`, on machines without a
  JDK.

## Alternatives rejected

- **Style Dictionary or another token tool:** a second pipeline and format
  for a problem the existing script already solves.
- **A Gradle task reading `tokens.json`:** the check would need a JDK, and
  the generator's logic would be split across two languages.
- **Generating at build time, not committed:** reviewers wouldn't see what a
  token change does to the phone, and the app couldn't build without Node.
- **A hand-written Kotlin theme with a comparing test:** still two places to
  edit, and the test only catches what it was written to compare.
