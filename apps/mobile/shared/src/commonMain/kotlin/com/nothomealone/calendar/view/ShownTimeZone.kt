package com.nothomealone.calendar.view

import com.nothomealone.auth.SessionState
import com.nothomealone.time.familyTimeZoneIn
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.datetime.TimeZone

/**
 * The zone the calendar's screens show times in, and why, as the web's shown-time-zone.tsx: the device's zone;
 * when that differs from the family's, the "Times in {{zone}} time" bar offers "Show family time", which switches
 * to the family's zone, and back (docs/calendar/spec.md › Time zones). The switch is a choice of the moment, kept
 * while the app runs ([FamilyTimeChoice]), never a setting the server keeps.
 */
data class ShownTimeZone(
    val device: TimeZone,
    /** The family's zone; null until the session loads, while the family has none, or one this phone doesn't know. */
    val family: TimeZone?,
    /** Whether the member switched to family time. */
    val familyTimeChosen: Boolean = false,
) {
    /** Whether the device's zone differs from the family's, so the bar shows. */
    val differs: Boolean get() = family != null && family.id != device.id

    /** Whether family time is shown: chosen, while it differs. */
    val familyTime: Boolean get() = differs && familyTimeChosen

    /** The zone times are shown in: the family's once the member switched, else the device's. */
    val shown: TimeZone get() = family?.takeIf { familyTime } ?: device

    /** The shown zone as the bar names it: "New York". */
    val shownName: String get() = zoneName(shown.id)

    /** Switches to family time, or back to the device's. */
    fun withFamilyTime(chosen: Boolean): ShownTimeZone = copy(familyTimeChosen = chosen)
}

/** The shown zone for [session], the family's zone read from it, with the member's choice of family time. */
fun shownTimeZoneOf(
    session: SessionState,
    device: TimeZone,
    familyTimeChosen: Boolean,
): ShownTimeZone = ShownTimeZone(device = device, family = familyTimeZoneIn(session), familyTimeChosen = familyTimeChosen)

/**
 * Whether the member switched to family time, one choice for the app's whole run: every calendar screen, the one
 * a link or Today's card opens too, shows the zone it was left in. Never saved, so the app starts on the phone's.
 */
class FamilyTimeChoice {
    private val state = MutableStateFlow(false)

    val chosen: StateFlow<Boolean> = state.asStateFlow()

    fun choose(chosen: Boolean) {
        state.value = chosen
    }
}
