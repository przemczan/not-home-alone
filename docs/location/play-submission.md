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
> it there, and check that the live privacy policy has its changes. Nothing in the repository
> or its release does this. Declarations sent with older texts don't name every
> use of location, so send them again.

> **Two sets of texts.** Everything up to [the monitoring-app rules](#the-monitoring-app-rules-checked-against-0001)
> matches the released app (0.13.0) and stays in force. The texts for the app with
> [one location switch](decisions/0012-one-location-switch.md) are
> [at the end](#from-the-release-with-0012), and wait for the release with it. The repository's
> app and its listing files have the newer ones already, so don't run Publish to Play with
> **listing** ticked before that release.

Steps marked **(you)** are the user's, as maintainer, in Play Console unless they
say otherwise. Do them after the one-time setup in
[releasing.md](../mobile-app/releasing.md#one-time-setup).

## What is ready in the repository

| Play asks for | Where it is |
| --- | --- |
| A prominent in-app disclosure, shown before the first location request | The first of the permission steps, "Share your location", "For your own reminders" or "What connections know", and again on the "With the app closed" step ([below](#the-disclosure-screen)) |
| The privacy policy, live, mentioning location | [notnullsoft.pl/nothomealone/privacy-policy/](https://notnullsoft.pl/nothomealone/privacy-policy/), with a "Location" section and the location permissions. Checked on 2026-12-30: it names own reminders and connections |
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
4. **The privacy policy.** Check that it has the changes [below](#the-privacy-policy-you).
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
[Polish](https://notnullsoft.pl/pl/nothomealone/privacy-policy/). **Published:** on
2026-12-30 the live policy named own reminders, with the changes below, and connections,
from [a Task of its own](/tasks/718d47f5-a12f-4f7e-8911-7d9fbee333b1). Where the two meet,
its words are newer than these.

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

## From the release with 0012

**Built, not released yet.** [Decision 0012](decisions/0012-one-location-switch.md) makes one
switch, On, Paused or Off, decide every use of a member's location. Use these texts only for
the release that has it. Until then the ones above stay.

**Yours to do, before that release:** change the instructions for reviewers, record a new
video and link it in both declarations, run Publish to Play with **listing** ticked, and
publish the privacy policy when the release comes out. The declarations' own texts, the data safety answers and the
disclosure's words stay true and don't change, except one line of data safety
([below](#data-safety-with-0012)).

### The disclosure steps with 0012

| Step | What it has |
| --- | --- |
| "Turn on location", from wherever it opens: the switch, the map, a person, a reminder, integrations, a check-in or "Share for a while" | The disclosure, above everything else. Then who will see the member, by name, with "Nobody" to choose. Then "Not now" and Continue |
| Android's location prompt | Opens only after Continue. Location is On from Continue, not before |
| "With the app closed" | The disclosure again, then Continue to Android's background setting, as today |

- "Turn on location" replaces "Share your location", "For your own reminders" and "What
  connections know". A Child without control keeps "Share your location", with Back in
  place of "Not now", as today.
- **"Not now" and Back change nothing:** location stays Off or Paused.
- **Turned on elsewhere,** such as in the web app: the same disclosure opens by itself when
  the app next opens on a phone that hasn't allowed location, once on each install, and from
  "Allow" beside the switch. No position is taken before Continue and Android's prompt.
- **With location allowed all the time already,** a panel asks who will see the member, without the
  disclosure, as no prompt follows.

### The reviewer's steps with 0012

In **App access**, in place of the Location sentence:

```text
Location: open Location, tap Turn on location, choose a family member under Who will see you, then Continue. The app explains each permission before Android asks. For a reminder at a place, open Location › the dots › Reminders.
```

The reviewer's account starts with location Off, so check on the demo server that it is. With
"Nobody" picked and nothing else set, the phone sends nothing and shows no notification, so the
steps name a family member.

### Data safety with 0012

The answers stay. A position kept only for own reminders or for connections is now deleted by
pausing or turning location off too, not by a switch of its own.

### The listing with 0012

In the Location bullet of `full_description.txt`, replace everything from "Sharing is off
until you turn it on" ("Udostępnianie jest wyłączone, dopóki go nie włączysz") to the end of the
bullet. The listing files in the repository have it:

```text
Your location is off until you turn it on, and you choose who sees you; a Child shares with their Parents until the Parents let them decide. You can also have nobody see you, and use it only for your own reminders or to tell services your family connects which family places you're at. Pausing it or turning it off stops all of these. While it is on and something you chose needs it, the app may collect your location in the background, even when the app is closed or not in use, and shows a notification whenever it does.
```

```text
Twoja lokalizacja jest wyłączona, dopóki jej nie włączysz, i to Ty wybierasz, kto Cię widzi; Dziecko udostępnia ją Rodzicom, dopóki nie pozwolą mu decydować. Możesz też wybrać, że nikt Cię nie widzi, i używać jej tylko do własnych przypomnień albo do informowania usług połączonych przez rodzinę, w których miejscach rodziny jesteś. Wstrzymanie lub wyłączenie zatrzymuje to wszystko. Gdy jest włączona i potrzebna do czegoś, co wybierzesz, aplikacja może zbierać Twoją lokalizację w tle, nawet gdy jest zamknięta lub nieużywana, i zawsze pokazuje wtedy powiadomienie.
```

### The privacy policy with 0012

It changes the policy as it is live on 2026-12-30. Families update at different times, so the
last paragraph keeps what is true of older versions. Publish it with a new date at the top,
in both languages, when the release comes out.

**In short:** replace the three points about location, from "The app shares your location"
to the one about connections:

```text
The app uses **your location** only if your family uses the Location module and your location is on. You turn it on yourself; for a Child who doesn't decide about their own location it is always on. You choose what it is used for: the members who see you, your own reminders at a place, and your family's integrations, such as Home Assistant. While it is paused or off, the app sends no location. See "Location" below.
```

```text
Aplikacja używa **twojej lokalizacji** tylko wtedy, gdy twoja rodzina korzysta z modułu Lokalizacja i twoja lokalizacja jest włączona. Włączasz ją samodzielnie; u Dziecka, które nie decyduje o własnej lokalizacji, jest zawsze włączona. Ty wybierasz, kto i co z niej korzysta: członkowie, którzy cię widzą, twoje własne przypomnienia w miejscu i integracje twojej rodziny, na przykład Home Assistant. Gdy jest wstrzymana albo wyłączona, aplikacja nie wysyła lokalizacji. Zobacz „Lokalizacja” poniżej.
```

**What the app uses, and why,** the row "Your location": replace "only while you share it, or
while your own reminders at a place or your family's connections use it":

```text
only while your location is on and something you chose uses it: members who see you, your own reminders at a place, or your family's integrations
```

```text
tylko gdy twoja lokalizacja jest włączona i potrzebna do czegoś, co wybierzesz: aby widzieli cię wybrani członkowie, do twoich własnych przypomnień w miejscu albo dla integracji twojej rodziny
```

**Location,** replace the paragraph "Sharing is opt-in":

```text
**Your location starts off.** The app takes no position until your location is on and you allow location access on your phone. One switch, On, Paused or Off, decides every use of it. Before you turn it on, the app says who will see you, and you can choose nobody. Paused and Off stop everything: members don't see you, your reminders about yourself don't come, and integrations are told that it isn't known where you are. A pause ends by itself at the time you chose, and your location is then on again as before. A Child who doesn't decide about their own location has no such switch, as below.
```

```text
**Na początku twoja lokalizacja jest wyłączona.** Aplikacja nie pobiera żadnej pozycji, dopóki twoja lokalizacja nie jest włączona i nie zezwolisz w telefonie na dostęp do lokalizacji. Jeden przełącznik, z opcjami Włączona, Wstrzymana i Wyłączona, decyduje o każdym jej użyciu. Zanim ją włączysz, aplikacja mówi, kto cię zobaczy, i możesz wybrać, że nikt. Wstrzymanie i wyłączenie zatrzymują wszystko: członkowie cię nie widzą, przypomnienia o tobie nie przychodzą, a integracje dostają informację, że nie wiadomo, gdzie jesteś. Wstrzymanie kończy się samo o wybranej porze i lokalizacja znów jest włączona, tak jak wcześniej. Dziecko, które nie decyduje o własnej lokalizacji, nie ma tego przełącznika; opisujemy to niżej.
```

**Location, "Your own reminders at a place":** replace everything after "Only you see your
reminders.":

```text
A reminder about you works while your location is on, also when nobody sees you. For this, the app sends your location, also in the background and with the app closed, only while such a reminder is set, and shows a notification. When nobody sees you, it says "Used for your own reminders. Nobody else sees it." Your family's server keeps only your newest position for this and which places you are in, with no history. No other member sees them, the admin included. Pausing or turning off your location stops this and deletes that position. So does deleting your last reminder about yourself, or your location history. Server backups keep it until newer backups replace them.
```

```text
Przypomnienie o tobie działa, gdy twoja lokalizacja jest włączona, także gdy nikt cię nie widzi. Do tego aplikacja wysyła twoją lokalizację, także w tle i gdy jest zamknięta, tylko dopóki masz ustawione takie przypomnienie, i pokazuje powiadomienie. Gdy nikt cię nie widzi, brzmi ono „Tylko do twoich przypomnień. Nikt inny jej nie widzi.” Serwer twojej rodziny przechowuje do tego tylko twoją najnowszą pozycję i to, w których miejscach jesteś, bez historii. Nie widzi ich żaden inny członek rodziny, także administrator. Wstrzymanie albo wyłączenie lokalizacji zatrzymuje to i usuwa tę pozycję. Tak samo działa usunięcie ostatniego przypomnienia o sobie albo historii lokalizacji. Kopie zapasowe serwera przechowują ją, dopóki nie zastąpią ich nowsze.
```

**Location, "What connections know":** call it "What integrations know" ("Co wiedzą
integracje"), and replace the name of the member's choice, "Connections may know which places
I'm at", with "Share with integrations" ("Udostępniaj integracjom"). Change the two references to it under
"What your family can connect" too, and write "integrations" where it quotes other names from the
app that now say so. The rest of it stays.

**Location, "Your phone sends for connections too":** replace the paragraph:

```text
**Your phone sends for integrations too.** While your location is on and "Share with integrations" is on, the app sends your location to your family's server for this **even if nobody in the family sees you**, also in the background and with the app closed. It does so only while a place is ticked and a connection or webhook asks for it, and it shows a notification saying what your location is used for. A position sent only for this is seen by nobody in the family in NotHomeAlone, the admin included. Your family's server keeps only your newest position for this and which places you are in, with no history. Pausing or turning off your location stops this and deletes them: integrations are then told that it isn't known where you are. Turning "Share with integrations" off, or deleting your location history, deletes them too. After you delete the history that choice stays on, so the app may send a new position. Server backups keep the old one until newer backups replace them, and what a connected service already received stays with it. A position sent only for your own reminders is never used for integrations, and a Parent's choice for a Child covers only what the Child shares.
```

```text
**Telefon wysyła lokalizację także dla integracji.** Gdy twoja lokalizacja i przełącznik „Udostępniaj integracjom” są włączone, aplikacja wysyła dla nich twoją lokalizację na serwer twojej rodziny, **nawet jeśli nikt z rodziny cię nie widzi**, także w tle i gdy jest zamknięta. Robi to tylko wtedy, gdy jakieś miejsce jest zaznaczone, a połączenie albo webhook o to pyta, i pokazuje powiadomienie, do czego służy twoja lokalizacja. Pozycji wysłanej tylko dla integracji nikt z rodziny nie widzi w NotHomeAlone, także administrator. Serwer twojej rodziny przechowuje do tego tylko twoją najnowszą pozycję i to, w których miejscach jesteś, bez historii. Wstrzymanie albo wyłączenie lokalizacji zatrzymuje to i usuwa te dane: integracje dostają wtedy informację, że nie wiadomo, gdzie jesteś. Usuwa je też wyłączenie „Udostępniaj integracjom” albo usunięcie historii lokalizacji. Po usunięciu historii ten wybór pozostaje włączony, więc aplikacja może wysłać nową pozycję. Kopie zapasowe serwera przechowują starą, dopóki nie zastąpią ich nowsze, a to, co połączona usługa już dostała, u niej zostaje. Pozycja wysłana tylko do twoich własnych przypomnień nigdy nie służy integracjom, a wybór Rodzica za Dziecko obejmuje tylko to, co Dziecko udostępnia.
```

**Location, "How to stop and delete":** replace the first two points:

```text
Pause or turn off your location in Location: in the app, on **Your location**, behind the dots on the map; in the web app, on the **Your location** tab. This stops every use of it. To hide from your family only, turn people off under "Who sees you". You can also withdraw the location permission in Android's settings. Signing out stops the phone too, and deletes positions not yet sent.
```

```text
Wstrzymaj albo wyłącz swoją lokalizację w Lokalizacji: w aplikacji na ekranie **Twoja lokalizacja**, pod trzema kropkami na mapie, a w aplikacji webowej na karcie **Twoja lokalizacja**. Zatrzymuje to każde jej użycie. Aby ukryć się tylko przed rodziną, wyłącz osoby w części „Kto cię widzi”. Możesz też cofnąć uprawnienie do lokalizacji w ustawieniach Androida. Wylogowanie również zatrzymuje wysyłanie z telefonu i usuwa pozycje, które nie zostały jeszcze wysłane.
```

Also replace the **Sharing** tab with **Your location** (**Udostępnianie** with **Twoja
lokalizacja**) wherever the policy, or the page about deleting an account, says how to delete the
location history.

**What the family's server keeps:** replace "for those who turned it on, their newest
position" in the part about reminders, and add the second line to the Location point:

```text
for those with a reminder about themselves, their newest position
since when each member's location has been on
```

```text
u osób, które mają przypomnienie o sobie, najnowszą pozycję
od kiedy lokalizacja każdego członka jest włączona
```

**Permissions the app asks for:** replace "only when sharing is switched on for you or you use
your location for your own reminders or for connections":

```text
only once your location is on, or you tap Continue to turn it on
```

```text
tylko gdy twoja lokalizacja jest włączona albo gdy stukniesz „Dalej”, aby ją włączyć
```

**A new paragraph after "Earlier versions: home or away":**

```text
**Earlier versions: switches of their own.** If Location shows "Use my location for my own reminders", your family has a version from before the one switch. There, pausing or stopping sharing stops only what members see. The app goes on sending your location for your own reminders and for connections, each until you turn off its own switch: "Use my location for my own reminders" and "Connections may know which places I'm at". Once the server is updated, Paused and Off stop these too, even if the app isn't updated yet and still says that they go on. The update shows you to nobody new. If something you used stops, you are told once.
```

```text
**Wcześniejsze wersje: osobne przełączniki.** Jeśli w Lokalizacji widzisz „Używaj mojej lokalizacji do moich przypomnień”, twoja rodzina ma wersję sprzed jednego przełącznika. Wstrzymanie albo zatrzymanie udostępniania zatrzymuje w niej tylko to, co widzą członkowie. Aplikacja nadal wysyła twoją lokalizację do twoich własnych przypomnień i dla połączeń, dopóki nie wyłączysz ich osobnych przełączników: „Używaj mojej lokalizacji do moich przypomnień” i „Połączenia mogą wiedzieć, w których miejscach jestem”. Po aktualizacji serwera wstrzymanie i wyłączenie zatrzymują także to, nawet jeśli aplikacja nie jest jeszcze zaktualizowana i nadal pisze, że to działa. Aktualizacja nie pokazuje cię nikomu nowemu. Jeśli coś, z czego korzystasz, przestanie działać, dostaniesz o tym jedno powiadomienie.
```

**The page about deleting an account,** its part on location history: replace what follows
"the position kept for that is deleted too" with:

```text
To stop every use of your location as well, turn it off on the **Your location** tab, or in the app on **Your location**. In versions from before the one switch, stop sharing there, and turn off **Use my location for my own reminders** and **Connections may know which places I'm at** too.
```

```text
Aby zatrzymać też każde użycie lokalizacji, wyłącz ją na karcie **Twoja lokalizacja**, a w aplikacji na ekranie **Twoja lokalizacja**. W wersjach sprzed jednego przełącznika zatrzymaj tam udostępnianie i wyłącz także **Używaj mojej lokalizacji do moich przypomnień** oraz **Połączenia mogą wiedzieć, w których miejscach jestem**.
```

### The video with 0012

**It needs a new take.** The first two shots of the video [above](#the-video) show "Share my
location" and "Share your location", which are gone. How to record it stays the same, except
these two points of the preparation:

- Turn location Off, with the second member still among the people chosen earlier. They are
  then picked when it is turned on.
- Set no reminder about yourself, and leave "Share with integrations" off. There are no other
  switches to turn off.

| Time | What the screen shows |
| --- | --- |
| 0–2 s | The family map, "Your location is off". Tap "Turn on location". |
| 2–10 s | "Turn on location", with the disclosure at its top and the second member picked below it. Hold it for 7 seconds so the words can be read, then tap Continue. |
| 10–30 s | As in the video above: Android's prompt, "With the app closed", Android's settings page, the notification with the app closed, and the second member's map. |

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
