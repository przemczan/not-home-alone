package com.nothomealone.location.reminders

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.nothomealone.data.api.FieldChange
import com.nothomealone.location.data.PlaceIcon
import com.nothomealone.location.data.PlaceName
import com.nothomealone.location.data.Reminder
import com.nothomealone.location.data.ReminderChanges
import com.nothomealone.location.data.ReminderDraft
import com.nothomealone.location.data.ReminderGroup
import com.nothomealone.location.data.ReminderMoment
import com.nothomealone.location.data.ReminderPlace
import com.nothomealone.location.data.ReminderRepeat
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.ui.map.isStale
import com.nothomealone.members.Member
import com.nothomealone.modules.ActionItem
import kotlin.time.Instant

/** The most a reminder's text may hold: the contracts' `REMINDER_TEXT_MAX_LENGTH`. */
internal const val REMINDER_TEXT_MAX_LENGTH = 200

/** A kind of place the form offers, with how many of the family's places are of it now. */
data class OfferedKind(
    val icon: PlaceIcon,
    val count: Int,
)

/**
 * A reminder being written, with the web form's rules (apps/web/src/surfaces/location/reminder-dialog.tsx): a new one,
 * one started from another module's [item], or [reminder] to change. Whoever saves it holds it, so turning the phone
 * keeps it, and its text never goes into saved state.
 */
@Stable
class ReminderForm(
    /** The reminder to change; null for a new one. */
    val reminder: Reminder? = null,
    /** The item a new one is linked to, whose title it starts with. */
    val item: ActionItem? = null,
    /** What was typed in the dock before the form opened. */
    typed: String = "",
) {
    private val startingText = reminder?.text ?: (item?.title ?: typed).trim().take(REMINDER_TEXT_MAX_LENGTH)
    private val hadLink = item != null || reminder?.link != null

    val text = TextFieldState(startingText)
    val scroll = ScrollState(initial = 0)

    private var pickedMemberId: String? by mutableStateOf(null)
    private var checked by mutableStateOf(false)

    var moment by mutableStateOf(reminder?.moment ?: ReminderMoment.Arrive)
    var place: ReminderPlace? by mutableStateOf(reminder?.place)
    var repeat by mutableStateOf(reminder?.repeat ?: ReminderRepeat.Once)

    /** The link stays; it can only be removed here. */
    var linked by mutableStateOf(hadLink)
        private set

    /** The picker of the place is open over the form. */
    var pickingPlace by mutableStateOf(false)

    var saving by mutableStateOf(false)

    /** Why the last save failed; null before one. */
    var failure: Exception? by mutableStateOf(null)

    /** One that came already: saving sets it again. */
    val came: Boolean get() = reminder?.group == ReminderGroup.Came

    val hasChanges: Boolean
        get() =
            text.text.toString() != startingText || pickedMemberId != null || linked != hadLink || place != reminder?.place ||
                moment != (reminder?.moment ?: ReminderMoment.Arrive) || repeat != (reminder?.repeat ?: ReminderRepeat.Once)

    val textMissing: Boolean get() = checked && text.text.isBlank()

    fun onMember(id: String) {
        pickedMemberId = id
    }

    fun removeLink() {
        linked = false
    }

    /** Whom it is about: the member themselves until another is picked, or nobody yet for one with view only. */
    fun memberId(family: ReminderFamily): String? = pickedMemberId ?: reminder?.memberId ?: family.meId?.takeIf { family.canEdit }

    fun isAboutMe(family: ReminderFamily): Boolean = memberId(family).let { it != null && it == family.meId }

    /**
     * Whom it can be about: the member first, unless they have view only, then whoever the map shows. The reminder's
     * own person stays, even once the map no longer shows them.
     */
    fun candidates(family: ReminderFamily): List<Member> {
        val me = family.me?.takeIf { family.canEdit || reminder?.memberId == it.id }
        val others = family.others
        val own =
            family.members.find { member ->
                member.id == reminder?.memberId && member.id != family.meId &&
                    others.none { it.id == member.id }
            }
        return listOfNotNull(me) + others + listOfNotNull(own)
    }

    /** With view and nobody sharing there is no one to choose, which the form says in their place. */
    fun nobodyToChoose(family: ReminderFamily): Boolean = family.onMap != null && candidates(family).isEmpty()

    fun personMissing(family: ReminderFamily): Boolean = checked && !personKnown(family)

    fun placeMissing(family: ReminderFamily): Boolean = checked && !placeKnown(family)

    /** The kinds of place offered: those of two places or more, and the one already chosen. */
    fun kinds(family: ReminderFamily): List<OfferedKind> {
        val chosen = listOf(reminder?.place, place).filterIsInstance<ReminderPlace.AnyOfKind>().map { it.icon }
        return PlaceIcon.entries
            .filter { it != PlaceIcon.Pin }
            .map { icon -> OfferedKind(icon, family.places.orEmpty().count { it.icon == icon }) }
            .filter { it.count >= KIND_MIN_PLACES || it.icon in chosen }
    }

    /**
     * The name of the place its person is at now, which it then comes at only on the next arrival; null when it isn't
     * known to be so. About another member it is said only while they share.
     */
    fun alreadyAt(
        family: ReminderFamily,
        now: Instant,
    ): String? {
        val where = place
        val person = memberId(family)?.let { id -> family.onMap?.find { it.member.id == id } }
        val latest = person?.latest
        val at = latest?.placeName as? PlaceName.AtPlace
        val matches =
            at != null &&
                when (where) {
                    null -> false
                    is ReminderPlace.Saved -> where.placeId == at.placeId
                    is ReminderPlace.AnyOfKind -> family.placeNamed(at.placeId)?.icon == where.icon
                }
        val known =
            person != null && latest != null && !isStale(latest.recordedAt, now) && (person.isYou || person.sharing == SharingState.Sharing)
        return at?.name?.takeIf { matches && known && moment == ReminderMoment.Arrive }
    }

    /** Whether it can be saved; what is missing is said in the form from then on. */
    fun check(family: ReminderFamily): Boolean {
        checked = true
        return text.text.isNotBlank() && personKnown(family) && placeKnown(family)
    }

    /** The new reminder of a form that passed [check]; null when something is still missing. */
    fun draft(family: ReminderFamily): ReminderDraft? {
        val about = memberId(family) ?: return null
        val where = place ?: return null
        return ReminderDraft(text.text.toString().trim(), about, moment, where, repeat, link = item?.link?.takeIf { linked })
    }

    /** Only what changed: the server checks each field sent, and a new place counts as setting it. */
    fun changes(before: Reminder): ReminderChanges {
        val words = text.text.toString().trim()
        return ReminderChanges(
            text = words.takeIf { it != before.text },
            memberId = pickedMemberId?.takeIf { it != before.memberId },
            moment = moment.takeIf { it != before.moment },
            place = place?.takeIf { it != before.place },
            repeat = repeat.takeIf { it != before.repeat },
            link = if (before.link != null && !linked) FieldChange(null) else null,
        )
    }

    private fun personKnown(family: ReminderFamily): Boolean =
        memberId(family).let { id -> id != null && candidates(family).any { it.id == id } }

    /** A deleted place may stay while something else is changed. */
    private fun placeKnown(family: ReminderFamily): Boolean =
        when (val where = place) {
            null -> false
            reminder?.place -> true
            is ReminderPlace.Saved -> family.places == null || family.placeNamed(where.placeId) != null
            is ReminderPlace.AnyOfKind -> true
        }

    private companion object {
        const val KIND_MIN_PLACES = 2
    }
}
