# 0008: Phone navigation: a bottom bar with Today, Shopping, Calendar, Chat and More

On a phone the bottom bar holds Today, Shopping, Calendar and Chat. More
opens a bottom sheet with Tasks, Notes and Settings. The More tab goes when
four or fewer modules are on.

- **Status:** agreed, 2026-12-12, in [Grilling: design system: brand colours, tone, mobile-first and themes](/tasks/fdee8427-0ce5-4e58-9da9-776973b4f1d6).
  Changed 2026-12-17: Members and Settings left the avatar menu for the More
  sheet, so More stays with any number of modules and the bar holds Today
  and three modules at most ([spec › Navigation](../spec.md#navigation)).
  Changed 2026-12-20: from 768px Settings left the side bar for the avatar
  menu at its foot, between the theme and Sign out.
  Changed 2026-12-24: from 768px Settings is back in the side bar, at its
  bottom, just above the avatar menu.

## Context

There are six destinations: the Today screen
([product 0011](../../product/decisions/0011-across-modules.md)) and five
modules, each of which can be switched off ([modules](../../modules/spec.md)).
A bottom bar holds five at most. not-unreachable's shell has no phone
navigation ([gaps](../research/family-hub-gaps.md#navigation-and-layout-on-phones)).
The [brand preview](../research/brand-preview.html#navigation) drew three
patterns.

## Decision

- **Under 768px:** a bottom bar with **Today, Shopping, Calendar, Chat,
  More**.
- **More** opens a bottom sheet with **Tasks, Notes, Settings**.
- **Switched-off modules leave the bar** and the sheet. With four or fewer
  modules on, the bar holds Today and every module, and More goes; Settings
  then opens from the avatar menu in the header.
- Each tab has an icon and a label, and the active tab is in the accent.
  Unread counts show as a badge (Chat, for example).
- **From 768px:** a side bar with every destination, as not-unreachable's
  sidebar ([0003](0003-mobile-first.md)).

## Reasons

- Home and the three modules used most on the go are one thumb tap away.
- The bar shrinks gracefully as modules are switched off.

## Alternatives rejected

- **A. A bottom bar with the five modules, and Today from the header:**
  hides the home screen, and few people tap a title to go home.
- **C. A menu button with a side drawer:** every switch is two taps, and the
  button is out of a thumb's reach.
