# 0003: Mobile-first web app

The phone layout is the base. Wider screens add to it at 768px and 1024px.
Every screen is designed and tested at 360px first.

- **Status:** agreed, 2026-12-12, in [Grilling: design system: brand colours, tone, mobile-first and themes](/tasks/fdee8427-0ce5-4e58-9da9-776973b4f1d6).

## Context

A phone in one hand in the shop is a main use. The web app is an installable
PWA ([architecture 0005](../../architecture/decisions/0005-web-app-stack.md)).
not-unreachable's shell is desktop-first: it has no breakpoints of its own
and only nine responsive class uses
([inventory](../research/not-unreachable-design-system.md#layouts-and-navigation)).

## Decision

- **Base styles are the phone's.** Wider layouts are added with `min-width`
  breakpoints, never taken away with `max-width` ones.
- **Breakpoints:**
  - under 768px: phone, with the bottom bar ([0008](0008-phone-navigation.md));
  - from 768px (`md`): the bottom bar becomes a side bar;
  - from 1024px (`lg`): content widens, up to not-unreachable's
    `--content-max`.
- **Every screen is designed and tested at 360px wide first.** The
  end-to-end tests run at a phone viewport as well as a desktop one.
- Phone padding is 16px. The installed PWA respects the safe areas.

## Reasons

- Building up from the phone keeps one layout, and the desktop becomes the
  easy case.
- Testing at 360px catches the smallest phones a family still uses.

## Alternatives rejected

- **Desktop-first, made to fit phones:** the phone, the main use, gets the
  leftovers.
- **A separate phone layout:** two layouts to keep in step for every screen.
