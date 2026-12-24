package com.nothomealone.calendar.ui.outside

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.nothomealone.calendar.data.OUTSIDE_CALENDAR_LINK_MAX_LENGTH
import com.nothomealone.calendar.data.OutsideCalendar
import com.nothomealone.profile.memberColours

/** What an outside calendar's form is for. */
sealed interface OutsideCalendarFormKind {
    data object Add : OutsideCalendarFormKind

    /** Its name and colour. */
    data class Edit(
        val calendar: OutsideCalendar,
    ) : OutsideCalendarFormKind

    data class ReplaceLink(
        val calendar: OutsideCalendar,
    ) : OutsideCalendarFormKind
}

/** What is wrong with an outside calendar's form. */
enum class OutsideCalendarFormProblem {
    NameMissing,
    LinkMissing,

    /** Not a link the server fetches. */
    LinkNotAllowed,

    /** The family has as many calendars as it can. */
    TooManyCalendars,
}

/**
 * An open form of an outside calendar. Its [link] is a secret and is nowhere else: the form is kept in memory only, never
 * saved, it doesn't print what it holds, and [forgetLink] empties it once it was accepted or the form closed.
 */
@Stable
class OutsideCalendarForm(
    val kind: OutsideCalendarFormKind,
    /** The colour a new calendar starts with. */
    newColour: String = memberColours.first(),
) {
    private val edited: OutsideCalendar? = (kind as? OutsideCalendarFormKind.Edit)?.calendar
    private val firstColour: String = edited?.colour ?: newColour

    val name = TextFieldState(edited?.name.orEmpty())
    val link = TextFieldState()
    var colour: String by mutableStateOf(firstColour)
    var private: Boolean by mutableStateOf(false)
    var problem: OutsideCalendarFormProblem? by mutableStateOf(null)

    val hasChanges: Boolean
        get() =
            name.text.toString() != edited?.name.orEmpty() ||
                link.text.isNotEmpty() ||
                colour != firstColour ||
                private

    /** The first thing missing before it is sent, or null. */
    internal fun check(): OutsideCalendarFormProblem? {
        val sendsName = kind !is OutsideCalendarFormKind.ReplaceLink
        val sendsLink = kind !is OutsideCalendarFormKind.Edit
        return when {
            sendsName && name.text.isBlank() -> OutsideCalendarFormProblem.NameMissing
            sendsLink && link.text.isBlank() -> OutsideCalendarFormProblem.LinkMissing
            sendsLink && link.text.trim().length > OUTSIDE_CALENDAR_LINK_MAX_LENGTH -> OutsideCalendarFormProblem.LinkNotAllowed
            else -> null
        }
    }

    /** Empties the link, and what undo would bring back of it. */
    @OptIn(ExperimentalFoundationApi::class)
    internal fun forgetLink() {
        link.clearText()
        link.undoState.clearHistory()
    }
}

/** The first colour none of [calendars] has, so a new one can be told apart; the first of all once each is taken. */
internal fun unusedColour(calendars: List<OutsideCalendar>): String {
    val used = calendars.map { it.colour }.toSet()
    return memberColours.firstOrNull { it !in used } ?: memberColours.first()
}
