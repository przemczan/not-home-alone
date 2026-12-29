# Location: the Play submission

What the `play` build needs for Google Play to accept it with background
location, and what to fill in where. It follows
[0003 › For the build](decisions/0003-android-collection.md#for-the-build) and
the policy notes in
[android-background-location.md](research/android-background-location.md#google-plays-background-location-policy).
The `fdroid` build needs none of this.

> **Yours to do, before a release that has [reminders at a place](reminders.md) or
> [places for connections](../integrations/home-assistant.md#places-for-connections):**
> fill in both declarations in Play Console as below, record the video and link
> it there, and publish the privacy policy's changes. Nothing in the repository
> or its release does this. Declarations sent with older texts don't name every
> use of location, so send them again.

Steps marked **(you)** are the user's, as maintainer, in Play Console unless they
say otherwise. Do them after the one-time setup in
[releasing.md](../mobile-app/releasing.md#one-time-setup).

## What is ready in the repository

| Play asks for | Where it is |
| --- | --- |
| A prominent in-app disclosure, shown before the first location request | The first of the permission steps, "Share your location", "For your own reminders" or "What connections know", and again on the "With the app closed" step ([below](#the-disclosure-screen)) |
| The privacy policy, live, mentioning location | [notnullsoft.pl/nothomealone/privacy-policy/](https://notnullsoft.pl/nothomealone/privacy-policy/), with a "Location" section and the location permissions. It doesn't name own reminders yet ([below](#the-privacy-policy-you)) |
| The privacy policy inside the app | About › Privacy policy, in the app's language (English or Polish) |
| The store listing saying the app uses location in the background | The Location bullet in `apps/mobile/fastlane/metadata/android/{en-US,pl-PL}/full_description.txt`, sent with Publish to Play's **listing** |
| A persistent notification while location is taken | The location service's notification, "Sharing your location with …", or, while nobody in the family sees the member, what it is used for: "Used for your own reminders. Nobody else sees it.", "Used to tell connections which places you're at. Nobody in the family sees it.", or "Used for your own reminders and to tell connections which places you're at. Nobody in the family sees it.", in the low-importance "Location sharing" channel |
| The permissions in the manifest | `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE_LOCATION`, and the service with `foregroundServiceType="location"`, in `apps/mobile/androidApp/src/main/AndroidManifest.xml` |

## Before you submit (you)

1. **The demo server.** Play's reviewers use it
   ([App access](../mobile-app/releasing.md#play-console-app-access)). On it,
   switch Location on, set a map (a downloaded area, or a hosted map), and
   give the reviewer's account edit on Location. Add a second member who
   shares with the reviewer, from a phone of yours, so the map shows someone.
   Add a place, so a reminder can be set.
2. **App access.** Add to the instructions: "Location: open Location
   and tap Share my location. For a reminder at a place, open Location › the
   dots › Reminders. The app explains each permission before Android asks."
3. **The listing.** Run Publish to Play with **listing** ticked, so the store
   shows the Location bullet before the review.
4. **The privacy policy.** Publish the changes [below](#the-privacy-policy-you).
5. **The video.** Record it as [below](#the-video), and upload it to YouTube as
   unlisted.

## Declarations (you)

All three are on **App content** in Play Console. Copy the texts as they are.
Each is within the form's limit of 500 characters.

### Location permissions (background location)

**App content › Sensitive app permissions › Location permissions.** The form
asks for two texts and a video. Under **Location access**, Play wants one
feature only: naming several gets the app rejected. That feature is the family
map; the other uses are named under **App purpose**.

- **App purpose:**

  ```text
  NotHomeAlone is a family hub that runs on the family's own server: calendar, chat, tasks, shopping list, notes, documents and a family map. On the map, members see those who share their location with them. Location is also used for place alerts, a member's own reminders at a place and, if allowed, telling a service the family connects, such as Home Assistant, when someone is at a family place, such as Home. Positions go only to the family's own server.
  ```

- **Location access:**

  ```text
  Family map: a member shares their location with the family members they choose, who see where they are on a map. A Child shares with their Parents until the Parents let them decide. Sharing is off until it is turned on. It needs location in the background so the map stays right while the app is closed, after the phone restarts, and when a family member taps "Locate now". Without it, the family would see an old position. A notification shows the whole time sharing runs.
  ```

- **Video:** the link to [the video](#the-video).

### Foreground service permissions

**App content › Foreground service permissions.** The form has ticks and a
video link, and asks for no description.

- **Location:** tick only **User-initiated location sharing**. Leave
  **Geofencing** unticked: from 2027-01-27 Google no longer accepts it as a use
  of a foreground service ([foreground services][play-foreground]).
- **Video:** the link to the same video.

### Precise location (from 2027-01-27)

Apps targeting API 37, as ours does, declare why they need
`ACCESS_FINE_LOCATION` rather than approximate location or the location
button. When Play Console shows the form, answer:

- **Use:** continuous location sharing, not a one-time request, so the location
  button doesn't fit.
- **Why precise:**

  ```text
  Family places such as Home or School are often 100 metres across or less. Approximate location is only accurate to about 3 km, so it can't tell whether a member arrived at or left a place, for alerts and for their own reminders, and the family map would show members kilometres from where they are. The member may still allow approximate location only: the app then shares that and says so.
  ```

### Other forms

- **Data safety:** under **Location**, both **Approximate** and **Precise**:
  collected, not shared (it goes to the family's own server, and on to the
  members the user chose, at their own direction; a service the family connects
  learns only which of the places a Parent ticked for it the member is at, never a
  position, and only once that is allowed in the app, where it
  is off to start), optional, for **App
  functionality**, encrypted in transit, and the user can ask for it to be
  deleted (Location › Your history › options › Delete my history). Own reminders
  and sending for connections change none of these answers: their positions go to
  the same server, no other member sees them, and deleting the history or turning
  the switch off deletes them.
- **Content rating:** answer yes to "shares the user's physical location with
  other users".
- **Target audience:** 18 and over, and no to "could appeal to children".
  Play asks apps directed at children not to request location; the app is for
  the family, installed on a child's phone by the Parents, and is not designed
  for children ([research](research/android-background-location.md#google-plays-background-location-policy)).

## The disclosure screen

The first of the permission steps
([android.md](android.md#permissions-in-steps)) opens with the disclosure, above
the button that brings up Android's first location prompt: "Share your location",
also for a Child without control, "For your own reminders", and "What connections
know". The second step,
"With the app closed", shows it again before Android's background request, as a
member who already allowed location while using the app starts there. Play
rejected 0.8.0 for showing it on the second step only.

Both are in
`apps/mobile/shared/src/commonMain/kotlin/com/nothomealone/location/setup/LocationSetupScreen.kt`,
words in `packages/translations/locales/{en,pl}/location.json` under
`phone.setup.background.disclosure`. No other screen asks Android for location.
Checked against Play's requirements:

| Play's requirement | The screen |
| --- | --- |
| Shown in the app's normal use, before the runtime request | It opens when the member switches sharing on, or takes the offer to use their location for their own reminders or for connections, before Android's first location prompt. It shows again before the background prompt (Android 10) or settings page (Android 11 and newer) |
| Not only in the privacy policy or the terms | At the top of the step, above everything else it says, in the main text colour |
| Uses the word "location" | "NotHomeAlone collects location data to enable …" |
| And "background", "when the app is closed", "always in use" or "when the app is not in use" | "… even when the app is closed or not in use." |
| Lists every feature that uses background location | Own reminders at a place, the family map, place alerts, "locate now", and telling connected services, such as Home Assistant and webhooks, when a member is at a family place, one a Parent ticked for them. Check-ins are taken in the foreground, by a tap. |
| Follows Google's pattern | "[This app] collects location data to enable [feature] … even when the app is closed or not in use." |
| The member may decline | "Not now" on the first step, where a Child without control has Back and Android's own "Don't allow". "No thanks" on the second, where "Without it" says what declining costs |

The English words:

```text
NotHomeAlone collects location data to enable your own reminders at a place, the family map, place alerts, “locate now” and telling connected services when you're at a family place, even when the app is closed or not in use.
```

The Polish words say the same:

```text
NotHomeAlone zbiera dane o lokalizacji, aby działały własne przypomnienia w miejscu, rodzinna mapa, powiadomienia o miejscach, „Zlokalizuj teraz” i informowanie połączonych usług, kiedy jesteś w miejscu rodziny, nawet gdy aplikacja jest zamknięta lub nieużywana.
```

## The privacy policy (you)

The live policy is on notnullsoft.pl, outside this repository, in
[English](https://notnullsoft.pl/nothomealone/privacy-policy/) and
[Polish](https://notnullsoft.pl/pl/nothomealone/privacy-policy/). It says that
the app takes a position only while the member shares, which own reminders make
untrue. Publish these changes, with a new date at the top, before the release. What
it says about connections changes in
[a Task of its own](/tasks/718d47f5-a12f-4f7e-8911-7d9fbee333b1).

**In short,** after the point about sharing your location:

```text
If you turn on "Use my location for my own reminders", the app also sends your location to your family's server for your own reminders at a place. Nobody else sees it.
```

```text
Jeśli włączysz „Używaj mojej lokalizacji do moich przypomnień”, aplikacja wysyła twoją lokalizację na serwer twojej rodziny także do twoich własnych przypomnień w miejscu. Nikt inny jej nie widzi.
```

**What the app uses, and why,** the row "Your location": replace "only while you
share it" with the first line, and add the second to the reasons:

```text
only while you share it, or while your own reminders at a place use it
To remind you when you arrive at or leave a place, if you set such a reminder.
```

```text
tylko gdy ją udostępniasz albo gdy korzystają z niej twoje własne przypomnienia w miejscu
Aby przypomnieć ci o czymś, gdy dotrzesz do miejsca albo je opuścisz, jeśli ustawisz takie przypomnienie.
```

**Location,** "Sharing is opt-in": replace its first sentence:

```text
The app takes no position until sharing is switched on for you, or you turn on your location for your own reminders, and you allow location access on your phone.
```

```text
Aplikacja nie pobiera żadnej pozycji, dopóki nie masz włączonego udostępniania albo nie włączysz używania lokalizacji do własnych przypomnień i nie zezwolisz w telefonie na dostęp do lokalizacji.
```

**Location,** a new paragraph after "What it is for":

```text
Your own reminders at a place. You can set a reminder for when you, or someone who shares with you, arrive at or leave a family place. Only you see your reminders. A reminder about you works while you share your location. If you don't share it, you can turn on "Use my location for my own reminders". The app then sends your location, also in the background and with the app closed, only while that switch is on and a reminder about you is set, and shows a notification saying "Used for your own reminders. Nobody else sees it." Your family's server keeps only your newest position for this and which places you are in, with no history. No other member sees them, the admin included. Pausing or stopping sharing doesn't stop this: turn the switch off, or delete your reminders about yourself. Turning the switch off, or deleting your location history, deletes that position. Server backups keep it until newer backups replace them.
```

```text
Twoje własne przypomnienia w miejscu. Możesz ustawić przypomnienie na chwilę, gdy ty albo ktoś, kto udostępnia ci lokalizację, dotrze do miejsca rodziny lub je opuści. Swoje przypomnienia widzisz tylko ty. Przypomnienie o tobie działa, gdy udostępniasz lokalizację. Jeśli jej nie udostępniasz, możesz włączyć „Używaj mojej lokalizacji do moich przypomnień”. Aplikacja wysyła wtedy twoją lokalizację, także w tle i gdy jest zamknięta, tylko dopóki ten przełącznik jest włączony i masz ustawione przypomnienie o sobie, i pokazuje powiadomienie „Tylko do twoich przypomnień. Nikt inny jej nie widzi.” Serwer twojej rodziny przechowuje do tego tylko twoją najnowszą pozycję i to, w których miejscach jesteś, bez historii. Nie widzi ich żaden inny członek rodziny, także administrator. Wstrzymanie ani zatrzymanie udostępniania tego nie wyłącza: wyłącz przełącznik albo usuń przypomnienia o sobie. Wyłączenie przełącznika albo usunięcie historii lokalizacji usuwa tę pozycję. Kopie zapasowe serwera przechowują ją, dopóki nie zastąpią ich nowsze.
```

**What the family's server keeps,** added to the Location point:

```text
each member's own reminders at a place and, for those who turned it on, their newest position and the places they are in, used only for those reminders
```

```text
własne przypomnienia każdego członka w miejscu oraz, u osób, które to włączyły, najnowszą pozycję i miejsca, w których są, używane tylko do tych przypomnień
```

**Permissions the app asks for:** replace "only when sharing is switched on for
you" with the first line, and add the second to "Location all the time" and
"Running in the background":

```text
only when sharing is switched on for you or you use your location for your own reminders
The same goes for your own reminders at a place, if you use your location for them.
```

```text
tylko gdy masz włączone udostępnianie albo używasz lokalizacji do własnych przypomnień
To samo dotyczy twoich własnych przypomnień w miejscu, jeśli używasz do nich lokalizacji.
```

## The video

30 seconds or less, showing one feature, the family map, as declared. Record it
in English, with the app signed in to the demo server before you start:
sign-in isn't shown. No sound is needed. Upload it to YouTube as unlisted. One
video serves both declarations.

**On an emulator.** An emulator with Android 11 or newer and Google Play will
do. Give it a fake position in its **Extended controls › Location**, at a public
place such as a park or a town square. A real phone needs a fake position too.

**Nothing private in view.** No real home address may be seen, on the map or
among the places, and no private notification: use an emulator or phone without
your own accounts, and clear its notifications first. The demo server's members
and places are made up.

Before recording, so only the two location steps come up:

- In Android's settings for the app, turn battery optimisation and "Pause app
  activity if unused" off, and allow physical activity. Leave location not
  allowed. On a real phone, use one whose maker has no checklist of its own,
  such as a Pixel.
- Stop sharing, but keep the second member chosen under who sees you.
- Turn "Use my location for my own reminders" and "Connections may know which places
  I'm at" off.
- Sign in as the second member on another emulator or in the web app, with the
  family map open, and record that screen for the last shot.

| Time | What the screen shows |
| --- | --- |
| 0–2 s | The family map. Tap "Share my location". |
| 2–10 s | "Share your location", with the disclosure at its top. Hold it for 7 seconds so the words can be read, then tap Continue. |
| 10–12 s | Only now does Android's first location prompt open: tap **While using the app**. |
| 12–15 s | "With the app closed", with the disclosure again. Hold it for 2 seconds, then tap Continue. |
| 15–19 s | Android's settings page for the app's location. Choose **Allow all the time**, then go back. |
| 19–25 s | Press Home, then swipe the app away from Recents. Pull down the notification shade: "Sharing your location with …" is still there. |
| 25–30 s | The second member's family map, with the first member on it, "Just now". |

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
| A persistent notification while it runs | Met. The location service's notification, the whole time it runs. |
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
[play-foreground]: https://support.google.com/googleplay/android-developer/answer/16965181
[play-monitoring]: https://support.google.com/googleplay/android-developer/answer/12955211
