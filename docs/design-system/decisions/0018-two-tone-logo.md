# 0018: The two-tone logo

The web app's logo keeps the "Not alone" mark and takes a new name beside it:
"nothomealone" in lowercase, "not" in Ember and "homealone" in the text
colour. The mobile app keeps the earlier logo for now.

- **Status:** agreed, 2026-12-25, in [Update NotHomeAlone web logo to the new light and dark logo set](/tasks/8690ecd0-a5ba-4ad8-87f1-f5cb007441e3): the user supplied the new files.

## Context

The logo of [0013](0013-not-alone-logo.md) set the name as "NotHomeAlone" in
one colour, and the web app drew it as live text. The user supplied a new set,
a full logo and an icon, each for light and dark backgrounds. The web app also
showed only the mark, with "NotHomeAlone" as plain text beside it when the
family had no name, so the full logo appeared nowhere.

## Decision

- **The mark's drawing is unchanged.** Its square is `#F4F4F2` in light, as
  before, and `#0A0A09` in dark instead of `#0F0F0E`: the `--nha-muted` token
  instead of `--nha-background`.
- **The name** is drawn as outlines, in lowercase: "not" in Ember
  (`--nha-indicator`), "homealone" in the text colour (`--nha-foreground`).
- **`<Logo />`** draws the same outlines inline, coloured by the tokens, so it
  follows the theme picked in the app. The `Wordmark` component is removed.
- **The app bar and the side bar** show the full logo when there is no family
  name to show, signed out or signed in. With one, they show the mark and the
  family name, as before ([0010](0010-family-name-screens.md)).
- **The mobile app keeps the logo of 0013.** Its drawables are made from
  `logo-mark-*.svg` and `logo-full-*.svg`, which stay for that alone.
- The product is still written "NotHomeAlone" in text, and that is the logo's
  accessible name.

## Reasons

- The two tones split the name where it is read: not, home alone.
- An inline drawing follows the app's theme, where an image file could only
  follow the system's.
- Without a family name, the header is the place for the app's own name, so
  the full logo goes there.

## Alternatives rejected

- **Replacing the earlier files:** the mobile app's logo would change with
  them, which is outside this change.
- **The name as live text in two colours:** it wouldn't match the supplied
  outlines.
