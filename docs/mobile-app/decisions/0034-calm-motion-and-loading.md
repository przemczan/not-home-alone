# 0034: One fade between screens, a late spinner, and an orange tab icon

Every screen changes with the same quick fade. Loading shows nothing at first,
then one spinner in the centre. The dock never changes its kind because
something loads. The selected tab is marked by an orange icon alone.

- **Status:** agreed, 2026-12-25, with the Plan of [Improvements](/tasks/0074868d-2d16-486c-9f9b-8e8406079543).
- **Supersedes:**
  - in [0012](0012-native-patterns-on-the-web-brand.md) and
    [0013](0013-navigation.md), the accent pill behind the active tab;
  - in [0014](0014-sizes-in-dp-and-sp.md), 14 sp as the smallest size, for
    the tabs' labels only;
  - in [0017](0017-loading-empty-error-offline.md), the skeletons and the
    rule against a spinner on a screen.

## Context

Used every day, the app flickered. Pushed screens slid in while tabs cut.
Grey rows flashed for a fraction of a second on almost every screen, since most
loads are quick. The dock jumped as More closed, because its search row came
back at full height over a panel that was still up. Today took "permissions not
known yet" for "nothing allowed", so its field turned into a wide orange button
until they loaded.

## Decision

- **One transition for every change of screen**, tabs, pushed screens, Back and
  signing in included: a 200 ms fade (`durationBase`). The new screen fades in
  over the old one, and Back fades the top one out over the one below. The
  screen underneath stays opaque. With reduced motion screens cut.
- **Loading says nothing for the first 300 ms**
  (`NhaScreenMotion.delayLoading`). After that there is one spinner in the
  middle of the free space, and the "Getting…" texts appear with it. Content
  that follows a spinner fades in. Content already in memory shows at once.
- **Today waits as a whole** on its first load: one spinner for all its
  sections, for at most a second once the modules are known. Then it shows what
  it has, and later sections fade in.
- **"Not known yet" is never "nothing allowed".** While data or permissions
  load, a dock keeps the row it will most likely have, greyed if it can't act
  yet, or shows a quiet grey row. It never shows an orange button that loading
  then takes away.
- **The dock's height goes one way.** A panel that replaces the dock's row or
  the tabs trades places with them as it rises and sinks.
- **The selected tab** has an icon in `indicator`, the same orange as the active
  icon in the web's side bar, and nothing behind it. Its label is in
  `foreground` and the others in `mutedForeground`. Every label is regular
  weight and 12 sp, or 11 sp where five don't fit.

## Reasons

- Most loads end within 300 ms, so most screens now open with no loading state.
- Fading both screens at once would dim the dock in the middle of every tab
  change, though it stands still.
- Grey rows guess the shape of what comes. When the guess is wrong the screen
  jumps anyway, and when the load is quick they only flash.

## Alternatives rejected

- **A slide for pushed screens and a cut for tabs:** two kinds of motion for
  what feels like the same act.
- **Keeping the grey rows, only later:** they still flash when a load ends just
  after the delay, and are heavier to look at than a spinner.
- **A spinner from the first frame:** it flashes as the grey rows did.
- **The brand's colour on the selected label too:** orange text that small is
  hard to read, and the icon is mark enough.
