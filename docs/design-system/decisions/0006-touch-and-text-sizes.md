# 0006: 44px touch targets and 16px body text on every screen

Every control and tappable row is at least 44px. Body text is 16px, and no
text is smaller than 14px, on every screen, phone or desktop.

- **Status:** agreed, 2026-12-12, in [Grilling: design system: brand colours, tone, mobile-first and themes](/tasks/fdee8427-0ce5-4e58-9da9-776973b4f1d6).

## Context

not-unreachable sizes for a mouse: 32px default controls, IconButton `xs`
24px, 14px body and 13px dense text
([gaps](../research/family-hub-gaps.md#touch-and-children)). The
[brand preview](../research/brand-preview.html#sizes) set 32px, 44px and
48px buttons and 14px, 16px and 18px text side by side.

## Decision

- **Touch target:** at least 44 × 44px for every control and tappable row.
  An icon smaller than that gets a 44px hit area. A link inside formatted
  text (`data-nha-prose`) is exempt, as WCAG 2.5.8 exempts inline targets:
  its line of text sets its size.
- **Body text:** 16px. **Smallest text:** 14px, for captions, secondary
  lines and bottom bar labels alike.
- **The same sizes on every screen**, whatever the pointer.
- The token values are in the [spec](../spec.md#sizes).

## Reasons

- 44px is Apple's touch minimum and WCAG 2.2's enhanced target size.
- 16px inputs stop phones zooming in on focus.
- Children's laptops and kitchen touch screens are touch too, so one size
  everywhere is simpler and safer.

## Alternatives rejected

- **48px and 17px:** roomier for children, but fewer rows fit a small phone.
- **44px and 16px on touch screens only, 32px and 14px with a mouse:** two
  densities to design and test, and a touch laptop reports a mouse.
