# 0008: Android 8.0 (API 26) and newer, targeting Android 17 (API 37)

The app installs on Android 8.0 (API 26) and newer, about 96% of active
devices. It compiles against and targets API 37. Older phones use the web
app.

- **Status:** agreed, 2026-12-15, in [Decide the mobile app's foundations](/tasks/784ff341-ee72-498d-b0ae-94b2d78012eb).

## Context

Google Play requires new apps and updates to target API 36 since 2026-08-31,
and is reported to require 37 by August 2027; Play sets no minimum. AndroidX
and current Compose need API 23 at least. API 26 reaches about 96.1% of
devices, 23 about 98.0%; Android 6–7 (API 23–25) is about 2% and has had no
security updates for years. Below 26, `java.time` needs desugaring, which
`kotlinx-datetime` relies on, and notification channels don't exist. F-Droid
sets no target rule, but Android refuses very old targets
([minimum-android-version.md](../research/minimum-android-version.md)). Family
phones are often hand-me-downs and shared
([accounts 0007](../../accounts-and-access/decisions/0007-shared-devices.md)),
and every family already has the web app in a browser.

## Decision

- **`minSdk` 26** (Android 8.0).
- **`compileSdk` and `targetSdk` 37** (Android 17), the newest AGP 9.5
  supports. Each year's new Android level is taken up before Play's August
  deadline. The app compiles against API 37's newest stable minor version,
  37.2, the platform the run environment installs; `targetSdk` stays 37.
- **Both flavors** use the same levels
  ([0011](0011-play-and-fdroid-flavors.md)).
- **StrongBox** (API 28+) holds the token's key where the phone has it, with
  a fallback, never required
  ([0006](0006-secure-storage-cache-offline.md)).
- **Raising `minSdk`** later is a new ADR, with the reach figures of the day.

## Reasons

- It reaches nearly every phone a family still uses, from 2017 on.
- It drops only phones that get no security fixes, for an app that holds a
  family's chat and a sign-in token.
- No desugaring and one notification path mean less code to test on old
  versions; Tink is fully supported.
- AndroidX raises its floor yearly, so 23 would soon move anyway.
- The web app covers the few older devices, so no family is shut out.

## Alternatives rejected

- **API 23 or 24:** about 2% more devices, for desugaring, two
  notification paths and phones without security updates.
- **API 28 or higher:** loses about 2.6% more devices for StrongBox, which is
  optional anyway.
- **`targetSdk` 36:** meets Play today, but needs another release before
  August 2027.
