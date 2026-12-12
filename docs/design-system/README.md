# Design system

NotHomeAlone's look: the design system, based on not-unreachable's, and the
logo, as SVG in dark and light variants.

- [spec.md](spec.md): what is known about the design system and the logo.

## Decisions

None yet.

## Research

- [research/not-unreachable-design-system.md](research/not-unreachable-design-system.md): not-unreachable's tokens, themes, components, layouts, icons, accessibility, lint rules, packaging and branding seam, each marked carry over, adapt or drop for a family hub.
- [research/family-hub-gaps.md](research/family-hub-gaps.md): the components and patterns a family hub needs that the design system lacks, per module.

## Links

- [Docs index](../README.md)
- [architecture](../architecture/README.md): where the design system package sits.
- Reference: not-unreachable's `docs/design/design-system.md` and `packages/design-system`.

## Open questions

- Which brand colours and tone fit a family app, while keeping not-unreachable's base? (Grilling)
- What does the logo look like: a few drawn options in dark and light, then one chosen? (Prototype)
- Is the app mobile-first in the browser, since a phone in the shop is a main use? (Grilling)
- Light and dark themes both, following the system setting? (Grilling)
- How is the package copied in: a one-time copy renamed like not-unreachable's, and what replaces its `nu-` prefix and brand check? (Grilling)
- What touch-target size and body text size suit phones and children, given 32px controls and 14px body today? (Grilling)
- Is a member's colour chosen or assigned, and is it shown on avatars and tasks too? A colour per member on the calendar is [decided](../product/decisions/0010-calendar-scope.md). (Grilling)
- What navigation does a phone get for five modules: a bottom bar, a menu, or another pattern? (Prototype)
- Are emoji allowed, in chat reactions and in the app's own copy, against the "no emoji" writing rule? (Grilling)
- How do the family name in the app header and on the Today screen, Settings › Family (family name and time zone), and the first admin's set-up steps for both look ([product 0016](../product/decisions/0016-family-name.md), [accounts 0021](../accounts-and-access/decisions/0021-family-time-zone.md))? (Grilling)
- Build or take a library for the calendar views and the Markdown editor? The voice recorder and drawing canvas wait for later ([product 0007](../product/decisions/0007-notes-scope.md)). (Research)
