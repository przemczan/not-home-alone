# Location: the Play submission

What the `play` build needs for Google Play to accept it with background
location, and what to fill in where. It follows
[0003 › For the build](decisions/0003-android-collection.md#for-the-build) and
the policy notes in
[android-background-location.md](research/android-background-location.md#google-plays-background-location-policy).
The `fdroid` build needs none of this.

Steps marked **(you)** are the user's, as maintainer, in Play Console. Do them
with the first release that carries Location, after the one-time setup in
[releasing.md](../mobile-app/releasing.md#one-time-setup).

## What is ready in the repository

| Play asks for | Where it is |
| --- | --- |
| A prominent in-app disclosure, shown before the background request | The "When the app is closed" step of the permission steps ([below](#the-disclosure-screen)) |
| The privacy policy, live, mentioning location | [notnullsoft.pl/nothomealone/privacy-policy/](https://notnullsoft.pl/nothomealone/privacy-policy/), with a "Location" section and the location permissions |
| The privacy policy inside the app | About › Privacy policy, in the app's language (English or Polish) |
| The store listing saying the app uses location in the background | The Location bullet in `apps/mobile/fastlane/metadata/android/{en-US,pl-PL}/full_description.txt`, sent with Publish to Play's **listing** |
| A persistent notification while location is taken | The location service's notification, "Sharing your location with …", in the low-importance "Location sharing" channel |
| The permissions in the manifest | `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE_LOCATION`, and the service with `foregroundServiceType="location"`, in `apps/mobile/androidApp/src/main/AndroidManifest.xml` |

## Before you submit (you)

1. **The demo server.** Play's reviewers use it
   ([App access](../mobile-app/releasing.md#play-console-app-access)). On it,
   switch Location on, set a map (a downloaded area, or a hosted map), and
   give the reviewer's account edit on Location. Add a second member who
   shares with the reviewer, from a phone of yours, so the map shows someone.
2. **App access.** Add to the instructions: "Location: open Location ›
   Sharing and switch sharing on. The app explains each permission before
   Android asks."
3. **The listing.** Run Publish to Play with **listing** ticked, so the store
   shows the Location bullet before the review.
4. **The video.** Record it as [below](#the-video), and upload it to YouTube as
   unlisted.

## Declarations (you)

All three are on **App content** in Play Console. Copy the texts as they are.

### Location permissions (background location)

**App content › Sensitive app permissions › Location permissions.** Play
wants one feature only: naming several gets the app rejected.

- **Feature:** Share your location with your family
- **Description:**

  ```text
  NotHomeAlone is a family hub that runs on the family's own server. With its Location module, a member shares their location with the family members they choose, who see them on a family map. Sharing is off until the member turns it on, and a notification shows the whole time it runs. Background location keeps sharing going while the app is closed, after the phone restarts, and when a family member asks for a fresh position with "locate now". Positions go only to the family's own server.
  ```

- **Why the app can't do without it:**

  ```text
  The family map is useful only if it shows where a member is now, not where they were when they last opened the app. Without background location, sharing stops when Android closes the app or the phone restarts, and the family sees an old position without knowing it.
  ```

- **Video:** the link to the video.

### Foreground service: location

**App content › Foreground service permissions.** Tick **Location** and its
task type **User-initiated location sharing**.

- **Description:**

  ```text
  The location foreground service runs while the member shares their location with their family. The member switches sharing on in Location, and can pause or stop it there. While it runs, a notification says that they share and with whom.
  ```

- **Impact if the task is deferred or interrupted:**

  ```text
  The family sees an old position, and alerts that a member arrived at or left a place such as Home or School come late or not at all.
  ```

- **Video:** the same video.

### Precise location (from 2027-01-27)

Apps targeting API 37, as ours does, declare why they need
`ACCESS_FINE_LOCATION` rather than approximate location or the location
button. When Play Console shows the form, answer:

- **Use:** continuous location sharing, not a one-time request, so the location
  button doesn't fit.
- **Why precise:**

  ```text
  Family places such as Home or School are often 100 metres across or less. Approximate location is only accurate to about 3 km, so it can't tell whether a member arrived at or left a place, and the family map would show members kilometres from where they are. The member may still allow approximate location only: the app then shares that and says so.
  ```

### Other forms

- **Data safety:** under **Location**, both **Approximate** and **Precise**:
  collected, not shared (it goes to the family's own server, and on to the
  members the user chose, at their own direction), optional, for **App
  functionality**, encrypted in transit, and the user can ask for it to be
  deleted (Location › Your history › options › Delete my history).
- **Content rating:** answer yes to "shares the user's physical location with
  other users".
- **Target audience:** 18 and over, and no to "could appeal to children".
  Play asks apps directed at children not to request location; the app is for
  the family, installed on a child's phone by the Parents, and is not designed
  for children ([research](research/android-background-location.md#google-plays-background-location-policy)).

## The disclosure screen

The second of the permission steps
([android.md](android.md#permissions-in-steps)), in
`apps/mobile/shared/src/commonMain/kotlin/com/nothomealone/location/setup/LocationSetupScreen.kt`,
words in `packages/translations/locales/{en,pl}/location.json` under
`phone.setup.background`. Checked against Play's requirements:

| Play's requirement | The screen |
| --- | --- |
| Shown in the app's normal use, before the runtime request | It opens when the member switches sharing on, before Android's prompt (Android 10) or its settings page (Android 11 and newer) |
| Not only in the privacy policy or the terms | Its own screen |
| Uses the word "location" | "NotHomeAlone collects location data to enable …" |
| And "background", "when the app is closed", "always in use" or "when the app is not in use" | "… even when the app is closed or not in use." |
| Lists every feature that uses background location | The family map, place alerts and "locate now". Check-ins are taken in the foreground, by a tap. |
| Follows Google's pattern | "[This app] collects location data to enable [feature] … even when the app is closed or not in use." |
| The member may decline | "No thanks", and "Without it" says what declining costs |

The Polish words say the same: "NotHomeAlone zbiera dane o lokalizacji, aby
działały rodzinna mapa, powiadomienia o miejscach i „Zlokalizuj teraz”, nawet
gdy aplikacja jest zamknięta lub nieużywana."

## When reminders at a place are built

[Reminders at a place](reminders.md) are designed, not built yet. They use a
member's location also while they share with nobody, so before the release that
has them:

- **Declarations:** the descriptions above say that positions are taken for
  sharing with the family, and that a notification says with whom. Add the
  member's own reminders to the background location and foreground service texts,
  and what happens to them if the service is interrupted. Keep one feature named,
  as Play asks.
- **Disclosure screen:** it lists every feature that uses background location, so
  it becomes "NotHomeAlone collects location data to enable your own reminders at
  a place, the family map, place alerts and “locate now” even when the app is
  closed or not in use.", and the same in Polish.
- **Ongoing notification:** "Used for your own reminders. Nobody else sees it."
  while nobody sees the member.
- **Data safety, the privacy policy, the store listing and the video:** check each
  against the new use.

## The video

30 seconds or less, in English, on a phone with Android 11 or newer and the
app in English, signed in to the demo server. Record the screen with
Android's own screen recorder; no sound is needed. Upload it to YouTube as
unlisted. One video serves both declarations.

| Time | What the screen shows |
| --- | --- |
| 0–4 s | Location. Tap "Share my location". |
| 4–8 s | The first step, "Share your location". Tap Continue, then **Allow while using the app** in Android's prompt. |
| 8–14 s | The disclosure screen, "When the app is closed". Hold it for 3 seconds so the words can be read, then tap Continue. |
| 14–19 s | Android's settings page for the app's location. Choose **Allow all the time**, then go back. |
| 19–22 s | The remaining steps: tap Later or Skip through them. |
| 22–26 s | Press Home, then swipe the app away from Recents. Pull down the notification shade: "Sharing your location with …" is still there. |
| 26–30 s | On a second device (or the web app), the family map shows the phone's member, "Just now". |

If Play's review asks for the "locate now" path, record a second take that
ends with a member tapping "Locate now" on the second device while the app is
closed, and the first phone's position updating.

## The monitoring-app rules, checked against 0001

Play allows apps that monitor another person only for parents monitoring
children or enterprises managing employees. Such apps declare
`isMonitoringTool` in the manifest, say so in the listing, and Play Protect
warns on every device they're installed on. They must never track another
adult, "even with their knowledge and permission"
([stalkerware][play-stalker], [monitoring tools][play-monitoring]).

How [0001](decisions/0001-family-map-and-who-shares.md) and
[0002](decisions/0002-child-control-and-consent.md) stand against them:

| Rule | NotHomeAlone |
| --- | --- |
| No adult is tracked without their own choice | Met. A Parent (every adult member: a flatmate or a grandparent is a Parent) shares only with the members they choose, off by default, and nobody, Parent or admin, turns their sharing on. |
| A persistent notification while it runs | Met. The location service's notification, the whole time it shares. |
| Not hidden, not presented as spying | Met. The app has its own launcher icon and name, the Child sees a one-time notice of who sees them, and the listing describes the feature. |
| Parents monitoring children | A Child without control shares with every Parent and can't pause it. That is the one case Play could read as monitoring: it is Parents and their children, which the rules allow, done in the open. |
| Consent and a say that grows | A Parent can hand the Child control of their own location, and a Parent stops a Child's sharing by changing their Location permission. |

**Decision for the submission:** the app is not declared a monitoring tool,
and the manifest has no `isMonitoringTool`. The flag is for apps where
monitoring is the core function, "exclusively designed and marketed" for it;
NotHomeAlone is a family hub where location is one optional module and
sharing is mutual and chosen. Declaring it would make Play Protect warn every
family member's phone that a monitoring app is installed, for a feature most
families use as two-way sharing.

**If Play's review disagrees** and asks for the flag, add
`<meta-data android:name="isMonitoringTool" android:value="child_monitoring" />`
to `apps/mobile/androidApp/src/play/AndroidManifest.xml`, add a sentence to
the listing that Parents see where a Child is, and resubmit. Play wants the
flag in every version code on every track from then on.

The rule that matters most in use: a Parent account must not be made a Child
to share someone's location without their choice. The member's role is the
family's own, set on its own server, and the Child sees the notice and the
notification, so it can't happen in secret.

## After you submit

Play may take up to several weeks to review an update that adds background
location, and the release waits with it. Keep the demo server and the
reviewer's account up until the review is done. If Play refuses the direct
battery-optimisation dialog (`REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`), switch
the `play` build to opening the battery settings list instead, as
[0003](decisions/0003-android-collection.md) planned.

[play-stalker]: https://support.google.com/googleplay/android-developer/answer/9888380
[play-monitoring]: https://support.google.com/googleplay/android-developer/answer/12955211
