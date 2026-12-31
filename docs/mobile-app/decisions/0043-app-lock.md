# 0043: An app lock over the screens

A member can lock the app on their phone. It then asks for the fingerprint, the
face or the phone's screen lock when it is opened, or after it was away longer
than the time they chose. The lock covers the screens. It encrypts nothing, so
notifications and location sharing go on.

- **Status:** agreed, 2026-12-31, in [Design the app lock and write down its rules](/tasks/522ce9df-da38-4a7a-a1f1-989a76365603), with its [design](../design/app-lock.html), which has every text in both languages. Built on Android in [App lock on Android, with the shared part both apps use](/tasks/aac46852-3c08-49f9-89be-0169ca45c0da), and on the iPhone in [App lock on iPhone with Face ID and Touch ID](/tasks/e76b31f2-e400-4637-b3af-bc426c61d670).
- **Adds to:**
  - [0006](0006-secure-storage-cache-offline.md): what signing out clears;
  - [0018](0018-version-prompt.md): what covers the version prompt.

## Context

Whoever holds an unlocked phone sees the family's data in the app. What was
agreed first: the lock is optional and per phone, switching it on or off asks to
unlock, the times are at once, 1 minute (the default), 5 and 15 minutes, the
phone's screen lock works when the sensor fails, and notifications keep their
text.

## Decision

### Opening and leaving

- **What unlocks the app is what unlocks the phone:** any fingerprint or face
  the phone accepts, or its PIN, pattern, password or passcode.
- **Opened from closed, it always asks.** That it is unlocked is kept in memory
  only, so it is gone once the system or a restart ended the app, or the member
  removed it from the recent apps. On an Android version where two Backs close
  the app ([0035](0035-two-backs-leave-the-app.md)), that counts too.
- **Leaving** is when the app is no longer on the screen: another app, the home
  screen, or the phone's screen going off. This is what `AppForeground` says
  already.
- **Not leaving:** what only lies over the app, such as the notification shade,
  Control Centre, a call's banner, a permission prompt, the unlock prompt
  itself, or another app beside it in a split screen.
- **Coming back,** the app asks if the time away is the chosen time or more. "At
  once" always asks. Once locked, it stays locked until someone unlocks it.
- **The clock** is the phone's time since it started, with sleep counted. It
  can't be set, so changing the phone's time does nothing. `TimeSource.Monotonic`
  can't be used: on Android it stands still while the phone sleeps.

### Trips the app starts itself

A trip is a screen of the system or another app that the app opened **for an
answer**: the camera, picking a photo or a file, saving a file, a permission
prompt or settings page that fills the screen, a passkey, a Google account.

- **A trip may take up to 1 minute** without asking, also with "at once". The
  other times are as long or longer, so they stay as they are.
- It ends as the app comes back, and covers only that one time away.
- **Not trips:** sharing to another app, a file opened in another app, a map
  app, a web page, and the phone's settings opened without waiting for an
  answer. The chosen time counts.
- **Signing in through the browser** needs no rule: signed out, there is no lock.
- On an iPhone the camera, the pickers and the browser sheet are part of the
  app, so they aren't leaving at all.
- When the app does ask after a trip, the photo or file is still there once it
  is unlocked.

### While locked

- **The lock covers everything the app draws**, dialogs and system sheets such
  as a file's preview too. Nothing under it can be touched or read by a screen
  reader, and the keyboard goes away.
- **The screens stay under it as they were**, so unsaved text is kept. They load
  as usual, so unlocking is quick, but count as not seen: nothing is marked as
  read, and no panel or prompt opens by itself.
- **A tapped notification, a link or a share waits** and opens after unlocking.
  The lock screen never says what waits. A newer one takes the place of an older
  one, as today.
- **A notification that asks for an action without a screen**, such as "locate
  now", does it at once.
- **What goes on:** notifications, location sharing, uploads and changes waiting
  to be sent.
- **Back leaves the app** and keeps it in memory, so unsaved text isn't lost.
  It never closes the app, as Back on a version prompt does.

### The unlock prompt

- It opens by itself once each time the app comes to the front locked. After a
  cancel or a failure it waits for "Unlock", so it can't come back in a loop.
- After too many wrong tries, the system itself asks for the screen lock.
- A face opens the app without another tap, where the phone allows it.
- Unlocking needs no connection.
- If a member doesn't let the app use Face ID, the iPhone asks for its passcode.

### The recent apps

While the app lock is on, whether locked or not, the recent apps never show the
app's screens:

| Phone                | How                                                                                                                                            |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Android 13 and newer | The system is told to keep no picture of the app. Screenshots still work                                                                       |
| Android 8 to 12      | `FLAG_SECURE`, the only way there. It blocks screenshots too, which the setting says                                                           |
| iPhone               | A plain cover with the app's mark, from the moment the app isn't in use until it is again. Not while a prompt the app itself opened is showing |

The screen is covered as the app leaves, not as it comes back, so nothing shows
for a moment before the lock.

Android draws the app live, not from a picture, when the recent apps are opened
from it. So on Android too, the app is covered whenever its windows lose the
focus: under the recent apps, and also behind the open notification shade. That
is no leaving, so it doesn't ask afterwards. It isn't covered while a trip or
the unlock prompt is open, or beside another app in a split screen.

### When the phone changes

- **The screen lock is removed:** the app stays locked and says why. The member
  sets a screen lock again, or signs out. The app lock never switches itself
  off, as a member who relies on it wouldn't know.
- **A fingerprint or face is added or removed:** nothing happens. Changing them
  takes the phone's screen lock, which opens the app anyway.

### The setting

- **App lock** is a row in Settings › This phone, for every member, with its
  value at the end. Its panel has the switch and, while it is on, the four times.
- **Switching it on or off asks to unlock** first. A cancel leaves it as it was.
- **Changing the time doesn't ask,** and saves at once. The longest is 15
  minutes, and whoever changes it has the app open already.
- **With no screen lock on the phone,** the switch is greyed and the panel says
  why. On Android its button opens the phone's settings. iOS lets no app open
  that page, so there the text alone says where to go. The panel looks again
  each time the app comes back.
- **The lock screen does the same** with no screen lock: "Open the phone's
  settings" takes the place of "Unlock" on Android, and on an iPhone "Unlock" is
  greyed. Coming back with a screen lock opens the prompt.
- **It is kept on the phone**, never on the server. Until it is read at start,
  the app draws only its background.

### Signing out

- **Signing out switches the app lock off** and forgets the time, whichever way
  the session ends: from Profile, from the lock screen, by changing the server,
  or because the server ended it. The next member starts without it.
- **From the lock screen** it doesn't ask to unlock. It asks the same question
  as Profile, with how many changes would be lost, and works offline.
- What waited to open is dropped, so the next member doesn't get it.

### What covers what

From the top: the system's prompt, the lock, the version prompt, the screens. The
version check runs under the lock, and its prompt shows after unlocking.

### What it protects, and what it doesn't

It keeps the family's data from someone who holds the phone unlocked and can't
unlock it themselves. It doesn't protect:

- against anyone whose fingerprint, face or code opens the phone, which the
  setting says;
- the data on the phone: the session token stays readable in the background, as
  location sharing and notifications need it, and
  [0006](0006-secure-storage-cache-offline.md) still protects it;
- notifications, which show the same text as today;
- what left the app, such as a file opened or shared elsewhere;
- against being signed out: anyone at the lock screen can do that, and nothing
  shows, but this phone stops sharing the member's location.

## Reasons

- One minute is already the time everyone gets by default, so a trip needs no
  number of its own. Without it, "at once" would ask after every photo.
- The version check waits for the network and the lock doesn't. With the version
  prompt on top, it would appear over a system prompt that is already open.
- Asking again can't lose anything, as the screens stay. So where a rule could go
  either way, the app asks.

## Rejected

- **"NotHomeAlone" as the lock screen's title:** one long word breaks in the
  middle at 200% text. The status line has the name.
- **Encrypting the token with the fingerprint or face:** location sharing and
  notifications would stop while locked.
- **Switching the lock off when the screen lock is gone:** a phone handed to
  someone without its screen lock would show everything.
- **Locking the member out when fingerprints change:** the code that allows the
  change opens the app too, so it would only annoy.
- **No limit on trips:** a phone taken while the camera is open would stay
  unlocked for as long as the camera does.
- **The member's name on the lock screen:** it is family data.
- **`FLAG_SECURE` on every Android version:** nobody could take a screenshot of
  a shopping list.

## For the build

- **The prompt on Android** takes `BIOMETRIC_WEAK or DEVICE_CREDENTIAL`, which
  every version from 8 allows; `BIOMETRIC_STRONG` with it fails on Android 9 and
  10. The prompt then has no cancel button of its own.
  `setConfirmationRequired(false)` lets a face open the app without a tap, but is
  only a hint ([PromptInfo.Builder](https://developer.android.com/reference/androidx/biometric/BiometricPrompt.PromptInfo.Builder)).
- **`BiometricPrompt` needs a `FragmentActivity`**, and `MainActivity` is a
  `ComponentActivity`. From `androidx.biometric` 1.4.0,
  `registerForAuthenticationResult()` takes a `ComponentActivity`
  ([release notes](https://developer.android.com/jetpack/androidx/releases/biometric)).
- **The prompt on an iPhone** is the policy
  [`deviceOwnerAuthentication`](https://developer.apple.com/documentation/localauthentication/lapolicy/deviceownerauthentication),
  which falls back to the passcode and fails with `passcodeNotSet` when there is
  none. Its reason leaves the app's name out, as Apple asks. Face ID needs
  `NSFaceIDUsageDescription`, in both languages.
- **The clock** is `SystemClock.elapsedRealtime()` on Android and
  `mach_continuous_time()` on iOS. Both count sleep.
- **The recent apps on Android 13 and newer:** `setRecentsScreenshotEnabled(false)`.
  The system may show the theme's window background instead.
- `PanelOverScreen` and Android's `TimePickerDialog` are windows of their own, as
  are iOS's system sheets. A lock drawn only in `App.kt`'s `Box` stays under them.
- Holding the lifecycle under the lock at `STARTED` would let the screens load
  while `LifecycleResumeEffect`, which marks a chat read, waits.
- `ShowPendingShare` and `ShowTappedNotification` in `SignedInShell.kt` open what
  waits, so they are what has to wait for unlocking.
- `onLeaveApp` finishes the activity. Back on the lock needs `moveTaskToBack`.
- On an iPhone the Face ID prompt itself makes the app inactive for a moment. That
  must neither count as coming back nor show the cover.
- `DevicePreferences` survives signing out. The app lock must not, so `AppLock`
  follows the session. A `SignOutCleaner` would switch it off too early: cleaners
  run while the member's screens are still there.
- **On an iPhone,** `AppLock.setInUse` gives the cover its rule: call it as the
  app becomes inactive and active again.
