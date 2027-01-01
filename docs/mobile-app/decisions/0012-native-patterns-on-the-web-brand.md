# 0012: Android's patterns on the web's brand

The app looks like NotHomeAlone and behaves like an Android app: the web's
tokens, type, icons and words, on edge-to-edge screens with a bottom bar,
system back, bottom sheets and pull to refresh.

- **Status:** agreed, 2026-12-15, in [Design the native mobile app](/tasks/373c3cd2-48f6-4887-968c-1208d593e9c8), with the design approved at its Review Design gate. That design page was retired and is in git history; [new-design.html](../design/new-design.html) draws the screens now. By [0027](0027-one-dock-on-every-screen.md), the bottom bar's tabs sit in the dock and there is no floating action button. By [0034](0034-calm-motion-and-loading.md), the active tab has an orange icon and no pill.

## Context

The web design system is our own look on library behaviour
([design-system spec](../../design-system/spec.md)), and the phone's tokens
and texts are generated from the same sources
([0003](0003-one-token-source.md), [0007](0007-translations-on-mobile.md)).
The components are ours on Compose Unstyled, with nothing from Material
([0002](0002-compose-unstyled-components.md)). A phone app copied from the web
page by page would feel like a wrapped website. Material's look would turn
it into a different product.

## Decision

- **From the web, as they are:** the Ember accent and the warm greys, the
  semantic aliases in light and dark, the eight member colours, the radii,
  Geist and Geist Mono, the type roles, Lucide icons at stroke 1.75, the
  logo, and every word. Screens use only the semantic aliases and the member
  colours, never a primitive.
- **From Android:**
  - **Edge-to-edge:** content draws under the status bar and the gesture
    bar. The top bar takes the status inset, and the bottom bar, sheets and
    composer take the gesture inset.
  - **System back and predictive back** ([0013](0013-navigation.md)).
  - **Bottom sheets** for actions, pickers, details and forms
    ([0015](0015-sheets-and-dialogs.md)).
  - **Pull to refresh** on every list root.
  - **Long-press** opens a list item's actions.
  - **The system's own surfaces:** the photo picker, the file picker, the
    camera, the share sheet, Custom Tabs, the per-app language setting and the
    notification permission dialog.
- **One accent action per flow.** The ink primary is the everyday button and
  the floating action button. The accent fill is kept for the step that
  matters in a flow: "Continue in your browser", sent messages, the active
  tab's pill, today in the calendar.
- **Our own drawing, not Material's:** a pressed state is a flat tint
  (`control-press`), not a ripple. Shapes are the token radii. Elevation is the
  token shadows. There are no tonal surfaces.
- The design file is the reference for every screen. Where the phone needs
  words the web doesn't have, its notes list them as new strings for
  `packages/translations`.

## Reasons

- Families use both the web and the phone, so the same colours, names and
  words mean nobody has to learn the app twice.
- Android users expect back, sheets and pull to refresh to work as in every
  other app. Doing them differently feels broken, not branded.
- A flat pressed tint and the token shadows can be expressed with Compose
  Foundation's indication and our theme alone, with no Material dependency.

## Alternatives rejected

- **The web's layouts copied page by page:** header menus and centred
  dialogs at the top of a tall screen are out of a thumb's reach, and there is
  no system back.
- **Material 3's look with our colours:** tonal surfaces, ripples and
  Material shapes would make a different product, and
  [0002](0002-compose-unstyled-components.md) rules Material out.
