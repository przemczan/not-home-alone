# 0018: The version prompt: block when nothing is in common, warn before

When the app and the server share no API version, a full screen says which
one needs updating and goes no further. While the app's API version is only
deprecated, a banner on the tab roots says a newer app exists. In the last 30
days before the sunset date, the banner can't be hidden.

- **Status:** agreed, 2026-12-15, in [Design the native mobile app](/tasks/373c3cd2-48f6-4887-968c-1208d593e9c8), with the [design](../design/mobile-app.html) approved at its Review Design gate.

## Context

The server answers `GET /api/meta` with its API versions, their retirement
dates and its release. It marks a deprecated version with `Deprecation` and
`Sunset` headers, and answers a retired one with `410 Gone`
([architecture 0014](../../architecture/decisions/0014-telling-old-apps-to-update.md),
[0013](../../architecture/decisions/0013-api-version-lifetime.md)). The
server can't name an app version, only API versions. The app ships through
Play, F-Droid and as a direct APK
([0011](0011-play-and-fdroid-flavors.md)).

## Decision

- **Update the app** (design 12.1): a full screen, with no bar and no way
  past. Back leaves the app. It shows:
  - one line on why;
  - the app's and the server's versions, as release and API version, in
    mono;
  - one primary button for the build: "Open the Play Store", "Open F-Droid",
    or "Download the update" for the direct APK (it now opens the App updates
    screen, [0026](0026-in-app-updates-for-the-github-apk.md)).

  It shows when `/api/meta` has no version in common and the server's are
  newer, and on any `410 Gone` with type `api-version-retired`.

- **The server needs an update** (12.2): the same full screen when the
  server's versions are older. It says to ask whoever runs the family's
  server, with "Try again" and "Change server". An admin also gets "Open the
  server's updates page", which opens the web's Settings › Updates in a
  Custom Tab.
- **A newer app is available** (12.3): a banner under the top bar of the tab
  roots, while the app's API version carries `Deprecation`.
  - "Update" opens the same store or download as 12.1.
  - The X hides the banner for this app version.
  - Within 30 days of the `Sunset` date, the banner comes back, can't be
    hidden, and reads "Update the app by {{date}} to keep using it."
- The check runs at start and whenever the app returns to the foreground
  after an hour or more, so a long-open app learns of a server update.

## Reasons

- Blocking only when nothing works, and warning well before, means no family
  meets the full screen without having seen the banner first. The exception
  is a server updated while the app sat unused.
- Naming which side is old sends the person to the right fix: the store, or
  the family's admin.
- One button per build avoids sending an F-Droid user to Play.

## Alternatives rejected

- **A dialog over the last screen:** it suggests the app could go on, and back
  would close it into screens that fail.
- **Store-side forced updates only (Play's in-app updates):** not on F-Droid
  or the direct APK, and they can't know the family server's versions.
- **Showing a minimum app version:** the server doesn't know one
  (architecture 0014).
