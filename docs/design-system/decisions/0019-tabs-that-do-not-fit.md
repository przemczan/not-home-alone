# 0019: Tabs that don't fit go in a More menu

A tab bar never scrolls sideways. It shows the tabs that fit, in order, and
ends with a **More** button whose menu holds the rest.

- **Status:** agreed, 2026-12-27, in [Redesign tabs](/tasks/5a7ae254-ae1d-4086-a01c-8c6c7ac4c200): the design was approved with the choices below ([mockup](../research/tabs-overflow.html)).

## Context

Tabs scrolled sideways when they didn't fit, with nothing to show that more
existed. Settings has eight, so it overflowed on every phone and just above
768px, where the side bar takes 240px. The last sections were easy to miss
and awkward to reach.

## Decision

- **As many tabs as fit**, by the measured width of the bar and its labels,
  not by a breakpoint: it follows the language, the text size, the side bar
  and a resized window. When all fit, there is no More.
- **The order never changes.** More's menu goes on where the bar ends, with
  the same icons, counts and disabled tabs.
- **More names the current tab when it is inside**, with the `indicator` line
  under it, and the menu marks it with a tick. A count shows in the menu
  only.
- **The first tab stays while it can.** The name on More is cut with an
  ellipsis at 160px, and the button shrinks to 96px in all before the first
  tab gives way.
- **A menu under the button at every width**, phones too.
- **Link tabs stay links** inside More. For in-page tabs, More sits beside the
  `tablist`, and tabs in the bar select on focus only while the selected tab
  is among them.
- **Focus stays in the bar** after a choice from More: on the button, or on
  the tab if it now shows. Settings and Account therefore mount their title
  and tab bar once, in a layout route around their tabs.

## Reasons

- The most used tabs stay one tap away, and the rest are two.
- The bar always says which tab is open, and no tab moves when another is
  chosen.
- It is built once, in `Tabs`, so every screen gets it.

## Alternatives rejected

- **One section picker** in place of the bar when it doesn't fit: every
  switch takes two taps, even to the most used tabs.
- **Two rows of tabs:** they take height from every phone screen, break the
  fixed 48px bar, and don't work for many Notes folders.
- **A bottom sheet on phones:** it covers the page for a short list, far from
  the button that opened it.
- **Scrolling with a fade or arrows at the edge:** it shows that there is
  more, but not what, and the last tab is still several swipes away.
