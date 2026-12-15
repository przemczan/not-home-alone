# Minimum Android version for the mobile app

What sets the lowest Android version the app can run on (`minSdk`) and the
version it must be built for (`targetSdk`, `compileSdk`), with device share
figures, ending in a recommendation for NotHomeAlone.

Checked 2026-12-15, by web search only. Figures from third-party pages are
marked as such; where nothing was found, it says so.

## API levels used below

| API | Android | Released |
| --- | --- | --- |
| 23 | 6.0 Marshmallow | 2015 |
| 24 | 7.0 Nougat | 2016 |
| 26 | 8.0 Oreo | 2017 |
| 28 | 9 Pie | 2018 |
| 29 | 10 | 2019 |
| 30 | 11 | 2020 |
| 36 | 16 | 2025 |
| 37 | 17 | 2026-06-16 |

## Google Play's targetSdk rule

- **Now:** new apps and app updates must target **API 36** (Android 16) from
  2026-08-31; developers could ask for an extension to 2026-11-01 (Play
  Console help, "Target API level requirements").
- Existing apps that don't update must target API 35 to stay visible to new
  users on newer Android versions.
- The standing rule: target an API level within one year of the latest major
  Android release.
- **2027:** news sites (TechRepublic, 9to5Google, Nov 2026) report **API 37**
  (Android 17) by **August 2027** for new apps and updates. Google's own Play
  help page did not list it yet in the copies found, so this is not confirmed
  from Google.
- The rule is only about `targetSdk`; Play sets no `minSdk`.

## F-Droid

- F-Droid sets no `targetSdk` rule for the apps it builds.
- Its client shows an "old app" banner on apps whose target is below what
  current Android expects (F-Droid blog, Feb 2024).
- Android itself refuses to install apps with a very old target: Android 14
  blocks `targetSdk` below 23, Android 15 below 24. A current target avoids
  this either way.

## What the libraries need as minSdk

| Library or feature | Minimum API | Source and confidence |
| --- | --- | --- |
| AndroidX (default) | 23 | AndroidX versions page: default minSdk 23, raised yearly, aimed at 99% of devices |
| Jetpack Compose | 23 | from BOM 2025.12.00 (Compose 1.10), per a Zendesk SDK notice; not found in Google's notes |
| Compose Multiplatform | 21 listed, 23 in practice | compatibility page lists 21 for 1.11; `components-resources` requires 23 since 1.10 (Kotlin Slack) |
| AGP 9.x | no floor found | release notes list a max API (37 for 9.5), no min |
| Ktor client, OkHttp engine | 21 | OkHttp works on API 21+; Ktor 3.x figure not found |
| Tink (`tink-android`) | 24 fully, 21 mostly | Tink setup docs |
| Robolectric 4.16 | 23 | dropped API 21–22; supports SDK 36 |
| Keystore StrongBox | 28 | hardware-dependent; fall back without it |
| `setUserAuthenticationParameters` | 30 | added in API 30; older devices use the deprecated `setUserAuthenticationValidityDurationSeconds` |

- In short: the stack works from **API 23**; nothing we'd use needs more than
  that except optional Keystore features.
- Below 26, `java.time` needs core library desugaring (and `kotlinx-datetime`
  relies on it on Android). Notification channels (needed for chat and
  reminder notifications) exist from 26; below that they are skipped by
  `NotificationCompat`.

## How many devices each minSdk reaches

Google no longer publishes a public distribution chart; the numbers come
through Android Studio and third-party trackers.

**Cumulative reach** (share on that API or newer), from apilevels.com
(StatCounter worldwide, April 2026, refreshed 2026-05-28), as quoted by a
secondary site:

| minSdk | Reach |
| --- | --- |
| 23 | 98.0% |
| 24 | not found (between 98.0% and 96.1%) |
| 26 | 96.1% |
| 28 | 93.5% |
| 29 | 91.1% |
| 30 | 86.9% |

**Per version, recent months:**

| Version | Android Studio data, 2026-10-19 (via heise.de) | StatCounter, Nov 2026 |
| --- | --- | --- |
| 17 | 1.0% | 11.2% |
| 16 | 25.4% | 32.0% |
| 15 | 14.7% | 16.2% |
| 14 | 15.3% | 11.0% |
| 13 | 11.8% | 10.6% |
| 12 | 9.6% | 6.9% |
| 11 | 10.5% | not found |
| 10 and older | about 11.7% (the remainder) | not found |

- The two sources measure differently (Play check-ins against web traffic),
  so they disagree on the newest versions; both put Android 10 and older at
  roughly a tenth of devices.
- Android 6–7 (API 23–25) is about 2% of devices; Android 8–9 (API 26–28)
  about 2.6%.
- I found no figures for families or shared tablets in particular.

## Choices compared

| minSdk | Reach | Gains over the one above | Loses |
| --- | --- | --- | --- |
| 23 | 98.0% | the AndroidX floor; widest reach | needs desugaring; Tink not fully supported; next AndroidX raise drops it |
| 24 | ~97% | Tink fully supported | still needs desugaring for `java.time` |
| 26 | 96.1% | `java.time` native, notification channels everywhere, adaptive icons | about 2% of devices (Android 6–7) |
| 28 | 93.5% | StrongBox possible | 2.6% more devices |

## What this means for NotHomeAlone

- **minSdk 26** (Android 8.0). Reasons:
  - Reaches about 96% of active devices, including tablets and phones from
    2017 on, which covers most hand-me-down family devices.
  - Android 6–7 devices (about 2%) haven't had security updates for years;
    the app holds a family's chat and sign-in token.
  - No desugaring for `java.time`, one notification path, and Tink fully
    supported, so less code to test on very old versions.
  - Headroom: AndroidX raises its default yearly, so 23 would likely have to
    move soon anyway.
  - Older devices still have the web app, which NotHomeAlone already ships,
    in their browser.
- **If the family's real devices say otherwise**, 24 costs only desugaring;
  below 23 is not possible with current Compose.
- **compileSdk 37 and targetSdk 37** (Android 17). Android 17 has been
  stable since June 2026, AGP 9.5 supports API 37, and Play is reported to
  require 37 by August 2027. Play's hard floor today is 36.
  Robolectric support for SDK 37 was not confirmed; tests can pin
  `@Config(sdk = 36)` until it is.
- **StrongBox and `setUserAuthenticationParameters`** are used when present
  (API 28+ and 30+), with a fallback, not required.
- **Re-check before the ADR:** the 2027 Play deadline on Google's own page,
  Compose's minSdk in Google's release notes, and the API 24 reach figure.
