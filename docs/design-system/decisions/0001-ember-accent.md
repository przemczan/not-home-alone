# 0001: not-unreachable's Ember accent, kept as it is

NotHomeAlone keeps not-unreachable's whole palette, Ember accent included, so
the two apps look like siblings.

- **Status:** agreed, 2026-12-12, in [Grilling: design system: brand colours, tone, mobile-first and themes](/tasks/fdee8427-0ce5-4e58-9da9-776973b4f1d6).

## Context

not-unreachable styles every screen through semantic aliases over its colour
ramps, so a new brand colour changes one file
([inventory](../research/not-unreachable-design-system.md#tokens)). The
[brand preview](../research/brand-preview.html) drew four accents (Ember,
Lagoon teal, Plum violet, Marigold yellow) on that base, in light and dark,
and every pair passes WCAG AA. Plum was recommended, because no status
colour uses violet.

## Decision

- The accent is **Ember**, with not-unreachable's values in both themes.
  The values are in the [spec](../spec.md#colours).
- The grays, the status colours (green, amber, red, blue), the near-black
  primary button and the dark theme are carried over unchanged.

## Reasons

- The two apps read as one family of products from the same author.
- The colours and their contrast fixes (`--accent-fill`, `--border-control`)
  are already tested, so nothing has to be tuned again.

## Alternatives rejected

- **B. Lagoon (teal):** calm, but close to the green success colour.
- **C. Plum (violet):** the only hue no status colour uses, but it sets the
  app apart from its sibling.
- **D. Marigold (yellow):** the most playful, but it needs dark text on its
  fill and a darker shade for focus and links.
