# 0014: 48 dp targets, 16 sp body text and the system font scale

On the phone every control and tappable row is at least 48 × 48 dp. Body
text is 16 sp and no text is under 14 sp. Text follows the system font
scale. Every other size is the web's value in pixels, read as dp.

- **Status:** agreed, 2026-12-15, in [Design the native mobile app](/tasks/373c3cd2-48f6-4887-968c-1208d593e9c8), with the design approved at its Review Design gate. That design page was retired and is in git history; [new-design.html](../design/new-design.html) draws the screens now. By [0027](0027-one-dock-on-every-screen.md), the header and the dock replace the top bar, the bottom bar and the floating action button, so their sizes no longer apply; the [UI guidelines](../ui-guidelines.md) have the new ones. By [0034](0034-calm-motion-and-loading.md), the tabs' labels are 12 sp.
- **Supersedes:** only the 44 × 44 dp line under Sizes in
  [0002](0002-compose-unstyled-components.md). The rest of 0002 stands.

## Context

[design-system 0006](../../design-system/decisions/0006-touch-and-text-sizes.md)
set 44 px targets, 16 px body text and 14 px as the smallest text on the web,
and [0002](0002-compose-unstyled-components.md) carried the 44 over to the
phone. Android's accessibility guidance and its own scanner ask for 48 dp.
Android also scales text by the user's font size setting, up to 200% from
Android 14.

## Decision

- **Touch targets: 48 × 48 dp** for every control and tappable row, with our
  own `minimumTouchTarget` modifier. A smaller drawn control gets a 48 dp hit
  area: a 24 dp checkbox, a 40 dp chip, a 32 dp avatar. A link inside
  formatted text is exempt, as on the web.
- **Text sizes in sp:** the type roles of `tokens.json`, read as sp.
  - Body: 16 sp. Smallest: 14 sp, for secondary lines, overlines and
    bottom bar labels alike.
  - Button labels: 16 sp medium.
  - Top bar titles: 20 sp, or 18 sp with a second line.
- **Fixed sizes in dp:**
  - The top bar is 56 dp and the bottom bar 64 dp, plus their system insets.
  - A list row is at least 56 dp, and 72 dp with two lines and a leading
    tile.
  - Buttons and fields are 48 dp. The floating action button is 56 dp.
  - Radii, spacing and shadows are the tokens' pixel values, read as dp.
- **Font scale:** respected, never capped. An avatar's initials are part of a
  picture of fixed size, so in the new design they keep theirs.
  - Rows, buttons and bars grow with their text. No text sits in a fixed
    height.
  - Labels wrap rather than truncate where the meaning would be lost. Long
    titles and previews truncate with an ellipsis.
  - The bottom bar's labels stay on one line. At large scales the bar grows
    taller rather than cutting a label.
  - The design is checked at 100% and 200% in the screenshot tests
    ([0010](0010-testing.md)).
- **Contrast:** text colours pass WCAG AA in both themes. Text uses
  `fg-1`, `fg-2`, `fg-3` or a status `*-fg` on its own tint. Accent-coloured
  text uses `accent-subtle-fg`, never `accent`, which passes only for icons
  and large shapes.

## Reasons

- 48 dp is Android's own minimum, and Play's accessibility scanner flags less.
- A phone held in one hand, often by a child, needs the roomier target more
  than a laptop does.
- Text in sp and layouts that grow with it keep the app usable for people who
  set large text. A cap would take that away.
- Reading the web's pixels as dp keeps one set of tokens for both platforms
  ([0003](0003-one-token-source.md)).

## Alternatives rejected

- **44 dp, as the web:** below Android's minimum, and flagged by its scanner.
- **Capping the font scale at 130%:** easier layouts, but it fails the people
  the setting is for.
- **17 sp body text:** roomier, but fewer rows fit, and the web's 16 already
  avoids zoom on focus
  ([design-system 0006](../../design-system/decisions/0006-touch-and-text-sizes.md)).
