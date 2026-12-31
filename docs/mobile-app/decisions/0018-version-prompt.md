# 0018: The version prompt: block when nothing is in common, warn before

When the app and the server share no API version, a full screen says which
one needs updating and goes no further. While the app's API version is only
deprecated, Today says a newer app exists. In the last 30 days before the
sunset date, that can't be hidden.

- **Status:** amended, 2026-12-23, in [Move Settings, Profile and sign-in to the new design](/tasks/20c6af63-465f-4681-b8b5-8af5204800a6): the banner became a row on Today, and "Update by {{date}}" the next step above its dock. Agreed 2026-12-15, in [Design the native mobile app](/tasks/373c3cd2-48f6-4887-968c-1208d593e9c8), with the design approved at its Review Design gate. That design page was retired and is in git history; [new-design.html](../design/new-design.html) draws the screens now. The app lock covers the prompt, by [0043](0043-app-lock.md).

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

- **Update the app:** a full screen, with no bar and no way past. Back
  leaves the app. It shows:
  - why, and that nothing the family has is lost;
  - the app's and the server's versions, each a row with its release and API
    version;
  - one primary button for the build, in the dock: "Open the Play Store",
    "Open F-Droid", or "Download the update" for the direct APK (it now opens the App updates
    screen, [0026](0026-in-app-updates-for-the-github-apk.md)). On iOS, "See how to update" opens the
    repository ([0033](0033-ios-app.md)).

  It shows when `/api/meta` has no version in common and the server's are
  newer, and on any `410 Gone` with type `api-version-retired`.

- **Update the server:** the same full screen when the
  server's versions are older. It says to ask whoever runs the family's
  server, with "Try again" and "Change the server". An admin also gets
  "Update it on the web", which opens the web's Settings › Updates in a
  Custom Tab. "Update the app" has "Change the server" too. Signed in, it
  signs out first, after asking.
- **A newer app is available**: a row on Today, while the app's API version
  carries `Deprecation`.
  - Updating opens the same store or download as "Update the app".
  - The member can hide it for this app version.
  - Within 30 days of the `Sunset` date, "Update by {{date}}" shows as the
    next step above Today's dock instead, and can't be hidden.
- The check runs at start and whenever the app returns to the foreground
  after an hour or more, so a long-open app learns of a server update.

## Reasons

- Blocking only when nothing works, and warning well before, means no family
  meets the full screen without having seen the warning first. The exception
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
