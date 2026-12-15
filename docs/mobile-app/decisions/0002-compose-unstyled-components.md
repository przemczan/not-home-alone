# 0002: Our own themed components on Compose Unstyled, not Material

The phone's components are our own, styled by the generated theme of
[0003](0003-one-token-source.md), built on Compose Unstyled where it has a
primitive and on Compose Foundation where it hasn't. No Composables UI
component is used as it is.

- **Status:** agreed, 2026-12-15, in [Decide the mobile app's foundations](/tasks/784ff341-ee72-498d-b0ae-94b2d78012eb).

## Context

The web design system is our own look (Ember, Geist, 44 px controls, our
radii, light and dark) on behaviour from libraries
([design-system spec](../../design-system/spec.md)). Compose Unstyled 2.11
gives accessible, unstyled behaviour (dialogs, menus, tabs, toggles, text
fields, drawers) on every Compose Multiplatform target, under MIT, with no
Material dependency. It has one maintainer and its API still changes; 27 of
our 53 web components can sit on one of its primitives
([compose-unstyled.md](../research/compose-unstyled.md#our-components-against-it)).
Composables UI, its styled sibling, is MIT but at 0.2.0 with its own look;
composables.com's paid kits aren't free software
([compose-unstyled.md](../research/compose-unstyled.md#composables-ui-and-the-paid-kits)).

## Decision

- **Base:** Compose Unstyled 2.11.x, pinned in the version catalog, using
  each component's own artifact rather than the umbrella one.
- **Theme:** Unstyled's strongly typed theme (`provide()` with our own
  classes), filled from the generated Kotlin theme, with light and dark
  following the system and the member's Auto / Light / Dark choice
  ([design-system 0004](../../design-system/decisions/0004-light-and-dark-themes.md)).
- **Our components:** each is a composable in `shared` named as its web
  counterpart (`Button`, `Dialog`, `Tabs`), so screens read in the same terms
  on both platforms. Those Unstyled lacks (Card, Alert, Toast, Badge,
  MessageBubble and the rest) are built on Compose Foundation.
- **Sizes:** our own modifier gives every control and tappable row 44 × 44 dp
  ([design-system 0006](../../design-system/decisions/0006-touch-and-text-sizes.md));
  Unstyled's deprecated size helper and its Bottom Sheet are not used (Drawer
  is).
- **Composables UI:** no component used as it is. Its MIT source may be read
  and a file adapted, keeping its notice.
- **Paid composables.com material:** not used.
- **If Unstyled stalls:** each component is one MIT file, so the ones we use
  are copied into `shared` under their notice. That is a later ADR.
- **The component list** for the phone, and the libraries for the calendar
  grid, image viewer, Markdown and QR, belong to the
  [design Task](/tasks/373c3cd2-48f6-4887-968c-1208d593e9c8), starting from
  the research note's table.

## Reasons

- Our look on behaviour, semantics and focus handling we don't write: the
  same split as the web system.
- Material 3 fights the look at every turn (ripples, sizes, shapes, colour
  roles), and theming it covers colour and type, not structure.
- Foundation alone means writing menus, dialogs and focus traps ourselves,
  the parts easiest to get wrong for TalkBack.
- MIT keeps the F-Droid build possible ([0011](0011-play-and-fdroid-flavors.md)).
- Pinning per component and the copy-out path cap the single-maintainer risk.

## Alternatives rejected

- **Material 3, restyled:** the most components, but a Material look we'd
  undo everywhere.
- **Compose Foundation only:** no outside UI dependency, but the hardest
  accessibility work is ours.
- **Composables UI as it is:** its own look, young, and restyling it costs as
  much as styling Unstyled.
- **Paid composables.com kits:** not free software, so out of a public AGPL
  repository and an F-Droid build.
