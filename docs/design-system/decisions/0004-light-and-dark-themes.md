# 0004: Light and dark themes, following the system, switched per device

Both themes ship. Each device follows the system setting until someone picks
Light or Dark on that device.

- **Status:** agreed, 2026-12-12, in [Grilling: design system: brand colours, tone, mobile-first and themes](/tasks/fdee8427-0ce5-4e58-9da9-776973b4f1d6).

## Context

not-unreachable has both themes. `useTheme` sets `data-theme` on `<html>`,
keeps the choice in `localStorage` and follows `prefers-color-scheme`
without one. `applyInitialTheme()` avoids a flash before the first render
([inventory](../research/not-unreachable-design-system.md#themes)).

## Decision

- **Light and dark**, with the values in the [spec](../spec.md#colours).
- **Auto / Light / Dark** switch; Auto, the default, follows the system.
- The choice is kept **on each device** (`localStorage`, key `nha-theme`),
  not on the member's account.
- not-unreachable's mechanism carries over as it is, renamed
  ([0005](0005-package-and-prefix.md)).

## Reasons

- The mechanism already exists and is tested.
- A shared kitchen tablet and a child's phone want different themes, even
  for the same member.

## Alternatives rejected

- **Always the system's, with no switch:** a member can't fix a device
  whose system setting they don't control.
- **Light only for now:** dark is already built, and phones at night want it.
