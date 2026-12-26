# 0013: The "Not alone" logo

NotHomeAlone's logo is a roof over two dots, a grown-up and a child, in Ember
on a rounded square, next to the name in Geist SemiBold.

- **Status:** agreed, 2026-12-12, in [Prototype: the NotHomeAlone logo in dark and light](/tasks/df2f7bae-3264-4f35-82fd-2b473dd73d1d).
- **Changed by:** [0018](0018-two-tone-logo.md), for the web app: a new name and dark square. The mark's drawing, and the mobile app's logo, stay as here.

## Context

The app needed its own logo, as SVG, in a variant for light backgrounds and
one for dark ([spec](../spec.md#logo)). not-unreachable's logo is a mark on a
rounded square, a route ending at a node in Ember, plus the name outlined in
Geist SemiBold. The palette is shared with not-unreachable
([0001](0001-ember-accent.md)), and the tone is warm and plain
([0002](0002-warm-plain-tone.md)). The
[logo options](../research/logo-options.html) drew five marks built the same
way, each in light and dark, at 16, 32, 64 and 192 px, as an app icon, as the
full logo, in the phone header and in a browser tab.

## Decision

- The mark is **B. Not alone**: a roof drawn as one rounded Ember stroke over
  two filled Ember dots, a larger one and a smaller one, on a rounded square
  in the page colour (`#f4f4f2` light, `#0f0f0e` dark).
- The full logo is the mark followed by "NotHomeAlone" in Geist SemiBold, in
  the text colour (`#0f0f0e` light, `#f4f4f2` dark).
- It is kept as drawn, with no changes. The files and where each is used are
  in the [spec](../spec.md#logo).

## Reasons

- It says the name as a picture: one home, more than one person in it.
- Three simple shapes stay apart at 16 px.
- Its stroke weight, round ends, node-like dots and Ember on a rounded square
  keep it close to not-unreachable's mark, so the two apps look related.

## Alternatives rejected

- **A. Home route:** the closest sibling of not-unreachable's route, but a
  house with one dot says "home" and not "not alone".
- **C. Hearth:** warm and on-accent, but a flame alone can read as "hot" or
  "fire".
- **D. Chat home:** the clearest at 16 px, but it leans towards chat, which
  is one module of several.
- **E. Lit window:** the most distinct, but at small sizes it looks like a
  grid or app-launcher icon.
