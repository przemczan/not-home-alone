package com.nothomealone.location.reminders

import androidx.compose.runtime.Composable
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.isNotFound
import com.nothomealone.location.data.PlaceIcon
import com.nothomealone.location.data.Reminder
import com.nothomealone.location.data.ReminderMoment
import com.nothomealone.location.data.ReminderPlace
import com.nothomealone.location.data.ReminderProblem
import com.nothomealone.location.sharing.failureText
import com.nothomealone.location.ui.untilText
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_location_switch_off
import com.nothomealone.resources.location_location_switch_paused_until
import com.nothomealone.resources.location_location_switch_reminder_form_not_working_off
import com.nothomealone.resources.location_location_switch_reminder_form_not_working_paused
import com.nothomealone.resources.location_places_alerts_not_sharing
import com.nothomealone.resources.location_places_icons_pin
import com.nothomealone.resources.location_reminders_any_place_family_home
import com.nothomealone.resources.location_reminders_any_place_home
import com.nothomealone.resources.location_reminders_any_place_in_sentence_family_home
import com.nothomealone.resources.location_reminders_any_place_in_sentence_home
import com.nothomealone.resources.location_reminders_any_place_in_sentence_school
import com.nothomealone.resources.location_reminders_any_place_in_sentence_shopping
import com.nothomealone.resources.location_reminders_any_place_in_sentence_sport
import com.nothomealone.resources.location_reminders_any_place_in_sentence_swimming
import com.nothomealone.resources.location_reminders_any_place_in_sentence_work
import com.nothomealone.resources.location_reminders_any_place_school
import com.nothomealone.resources.location_reminders_any_place_shopping
import com.nothomealone.resources.location_reminders_any_place_sport
import com.nothomealone.resources.location_reminders_any_place_swimming
import com.nothomealone.resources.location_reminders_any_place_work
import com.nothomealone.resources.location_reminders_errors_link_not_available
import com.nothomealone.resources.location_reminders_errors_person_not_allowed
import com.nothomealone.resources.location_reminders_errors_place_gone
import com.nothomealone.resources.location_reminders_errors_too_many
import com.nothomealone.resources.location_reminders_no_place_left_family_home
import com.nothomealone.resources.location_reminders_no_place_left_home
import com.nothomealone.resources.location_reminders_no_place_left_school
import com.nothomealone.resources.location_reminders_no_place_left_shopping
import com.nothomealone.resources.location_reminders_no_place_left_sport
import com.nothomealone.resources.location_reminders_no_place_left_swimming
import com.nothomealone.resources.location_reminders_no_place_left_work
import com.nothomealone.resources.location_reminders_reasons_app_too_old_body
import com.nothomealone.resources.location_reminders_reasons_app_too_old_title
import com.nothomealone.resources.location_reminders_reasons_no_android_phone_body
import com.nothomealone.resources.location_reminders_reasons_no_android_phone_title
import com.nothomealone.resources.location_reminders_reasons_no_place_of_the_kind_body
import com.nothomealone.resources.location_reminders_reasons_own_location_not_used_body
import com.nothomealone.resources.location_reminders_reasons_own_location_not_used_title
import com.nothomealone.resources.location_reminders_reasons_person_body
import com.nothomealone.resources.location_reminders_reasons_person_location_off_body
import com.nothomealone.resources.location_reminders_reasons_phone_location_off_body
import com.nothomealone.resources.location_reminders_reasons_phone_location_off_title
import com.nothomealone.resources.location_reminders_reasons_phone_permission_missing_body
import com.nothomealone.resources.location_reminders_reasons_phone_permission_missing_title
import com.nothomealone.resources.location_reminders_reasons_place_deleted_body
import com.nothomealone.resources.location_reminders_reasons_place_deleted_title
import com.nothomealone.resources.location_reminders_reasons_shared_device_body
import com.nothomealone.resources.location_reminders_reasons_shared_device_title
import com.nothomealone.resources.location_reminders_reasons_view_only_body
import com.nothomealone.resources.location_reminders_reasons_view_only_title
import com.nothomealone.resources.location_reminders_reasons_waiting_for_phone_body
import com.nothomealone.resources.location_reminders_reasons_waiting_for_phone_title
import com.nothomealone.resources.location_reminders_when_other_arrive
import com.nothomealone.resources.location_reminders_when_other_arrive_no_place
import com.nothomealone.resources.location_reminders_when_other_leave
import com.nothomealone.resources.location_reminders_when_other_leave_no_place
import com.nothomealone.resources.location_reminders_when_you_arrive
import com.nothomealone.resources.location_reminders_when_you_arrive_no_place
import com.nothomealone.resources.location_reminders_when_you_leave
import com.nothomealone.resources.location_reminders_when_you_leave_no_place
import com.nothomealone.resources.location_states_location_off
import com.nothomealone.resources.location_states_not_sharing
import com.nothomealone.resources.location_states_paused
import com.nothomealone.resources.location_states_paused_until
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/** The icon of where a reminder comes: its place's, the kind's, or a plain pin once it is deleted. */
fun reminderPlaceIcon(
    place: ReminderPlace,
    family: ReminderFamily,
): PlaceIcon =
    when (place) {
        is ReminderPlace.AnyOfKind -> place.icon
        is ReminderPlace.Saved -> family.placeNamed(place.placeId)?.icon ?: PlaceIcon.Pin
    }

/** Where a reminder comes, on its own: "Any shopping place", or the place's name; null once it is deleted. */
@Composable
fun reminderPlaceText(
    place: ReminderPlace,
    family: ReminderFamily,
): String? =
    when (place) {
        is ReminderPlace.AnyOfKind -> stringResource(anyPlaceText(place.icon))
        is ReminderPlace.Saved -> family.placeNamed(place.placeId)?.name
    }

/** "When you arrive at Home", without the place once it is deleted. */
@Composable
fun reminderWhenText(
    reminder: Reminder,
    family: ReminderFamily,
): String {
    val place =
        when (val where = reminder.place) {
            is ReminderPlace.AnyOfKind -> stringResource(anyPlaceInSentenceText(where.icon))
            is ReminderPlace.Saved -> family.placeNamed(where.placeId)?.name
        }
    val arrives = reminder.moment == ReminderMoment.Arrive
    if (reminder.memberId == family.meId) {
        return when {
            place == null && arrives -> stringResource(Res.string.location_reminders_when_you_arrive_no_place)
            place == null -> stringResource(Res.string.location_reminders_when_you_leave_no_place)
            arrives -> stringResource(Res.string.location_reminders_when_you_arrive, place)
            else -> stringResource(Res.string.location_reminders_when_you_leave, place)
        }
    }
    val name = family.nameOf(reminder.memberId)
    return when {
        place == null && arrives -> stringResource(Res.string.location_reminders_when_other_arrive_no_place, name)
        place == null -> stringResource(Res.string.location_reminders_when_other_leave_no_place, name)
        arrives -> stringResource(Res.string.location_reminders_when_other_arrive, name, place)
        else -> stringResource(Res.string.location_reminders_when_other_leave, name, place)
    }
}

/** Why a reminder can't work now, and what to do about it. */
data class ReminderProblemText(
    val title: String,
    val body: String,
)

/** The words of the server's code for why [reminder] can't work now; null while it can. */
@Composable
fun reminderProblemText(
    reminder: Reminder,
    family: ReminderFamily,
    now: Instant,
    timeZone: TimeZone,
): ReminderProblemText? {
    val problem = reminder.notWorking ?: return null
    val name = family.nameOf(reminder.memberId)
    val untilTheyShare = stringResource(Res.string.location_reminders_reasons_person_body, name)
    return when (problem.reason) {
        ReminderProblem.PersonPaused -> {
            val until = problem.pausedUntil
            ReminderProblemText(
                title =
                    if (until == null) {
                        stringResource(Res.string.location_states_paused)
                    } else {
                        stringResource(Res.string.location_states_paused_until, untilText(until, now, timeZone))
                    },
                body = untilTheyShare,
            )
        }

        ReminderProblem.PersonNotSharing -> {
            ReminderProblemText(stringResource(Res.string.location_states_not_sharing), untilTheyShare)
        }

        ReminderProblem.PersonNotShown -> {
            ReminderProblemText(stringResource(Res.string.location_places_alerts_not_sharing), untilTheyShare)
        }

        ReminderProblem.PersonLocationOff -> {
            ReminderProblemText(
                stringResource(Res.string.location_states_location_off),
                stringResource(Res.string.location_reminders_reasons_person_location_off_body, name),
            )
        }

        ReminderProblem.NoPlaceOfTheKind -> {
            val kind = reminder.place as? ReminderPlace.AnyOfKind
            ReminderProblemText(
                stringResource(kind?.let { noPlaceLeftText(it.icon) } ?: Res.string.location_reminders_reasons_place_deleted_title),
                stringResource(Res.string.location_reminders_reasons_no_place_of_the_kind_body),
            )
        }

        ReminderProblem.PlaceDeleted -> {
            ReminderProblemText(
                stringResource(Res.string.location_reminders_reasons_place_deleted_title),
                stringResource(Res.string.location_reminders_reasons_place_deleted_body),
            )
        }

        ReminderProblem.ViewOnly -> {
            ReminderProblemText(
                stringResource(Res.string.location_reminders_reasons_view_only_title),
                stringResource(Res.string.location_reminders_reasons_view_only_body),
            )
        }

        ReminderProblem.PhoneLocationOff -> {
            ReminderProblemText(
                stringResource(Res.string.location_reminders_reasons_phone_location_off_title),
                stringResource(Res.string.location_reminders_reasons_phone_location_off_body),
            )
        }

        ReminderProblem.PhonePermissionMissing -> {
            ReminderProblemText(
                stringResource(Res.string.location_reminders_reasons_phone_permission_missing_title),
                stringResource(Res.string.location_reminders_reasons_phone_permission_missing_body),
            )
        }

        ReminderProblem.OwnLocationNotUsed -> {
            val until = problem.pausedUntil
            when {
                family.yourLocation?.hasSwitch != true -> {
                    ReminderProblemText(
                        stringResource(Res.string.location_reminders_reasons_own_location_not_used_title),
                        stringResource(Res.string.location_reminders_reasons_own_location_not_used_body),
                    )
                }

                until == null -> {
                    ReminderProblemText(
                        stringResource(Res.string.location_location_switch_off),
                        stringResource(Res.string.location_location_switch_reminder_form_not_working_off),
                    )
                }

                else -> {
                    ReminderProblemText(
                        stringResource(Res.string.location_location_switch_paused_until, untilText(until, now, timeZone)),
                        stringResource(Res.string.location_location_switch_reminder_form_not_working_paused),
                    )
                }
            }
        }

        ReminderProblem.WaitingForPhone -> {
            ReminderProblemText(
                stringResource(Res.string.location_reminders_reasons_waiting_for_phone_title),
                stringResource(Res.string.location_reminders_reasons_waiting_for_phone_body),
            )
        }

        ReminderProblem.AppTooOld -> {
            ReminderProblemText(
                stringResource(Res.string.location_reminders_reasons_app_too_old_title),
                stringResource(Res.string.location_reminders_reasons_app_too_old_body),
            )
        }

        ReminderProblem.NoAndroidPhone -> {
            ReminderProblemText(
                stringResource(Res.string.location_reminders_reasons_no_android_phone_title),
                stringResource(Res.string.location_reminders_reasons_no_android_phone_body),
            )
        }

        ReminderProblem.SharedDevice -> {
            ReminderProblemText(
                stringResource(Res.string.location_reminders_reasons_shared_device_title),
                stringResource(Res.string.location_reminders_reasons_shared_device_body),
            )
        }
    }
}

/** Why the server refused a reminder, or it couldn't be reached. */
internal fun reminderFailureText(cause: Exception): StringResource {
    val problem = (cause as? ApiProblemException)?.problem ?: return failureText(cause)
    return when {
        problem.type == TOO_MANY_REMINDERS_PROBLEM -> Res.string.location_reminders_errors_too_many
        problem.type == MEMBER_NOT_ALLOWED_PROBLEM -> Res.string.location_reminders_errors_person_not_allowed
        cause.isNotFound() -> Res.string.location_reminders_errors_place_gone
        LINK_NOT_AVAILABLE_REASON in problem.reasons -> Res.string.location_reminders_errors_link_not_available
        else -> failureText(cause)
    }
}

/** "Any shopping place"; never asked for the plain pin, which is no kind of place. */
internal fun anyPlaceText(icon: PlaceIcon): StringResource =
    when (icon) {
        PlaceIcon.Home -> Res.string.location_reminders_any_place_home
        PlaceIcon.FamilyHome -> Res.string.location_reminders_any_place_family_home
        PlaceIcon.School -> Res.string.location_reminders_any_place_school
        PlaceIcon.Work -> Res.string.location_reminders_any_place_work
        PlaceIcon.Sport -> Res.string.location_reminders_any_place_sport
        PlaceIcon.Swimming -> Res.string.location_reminders_any_place_swimming
        PlaceIcon.Shopping -> Res.string.location_reminders_any_place_shopping
        PlaceIcon.Pin -> Res.string.location_places_icons_pin
    }

/** [anyPlaceText] inside a sentence. */
private fun anyPlaceInSentenceText(icon: PlaceIcon): StringResource =
    when (icon) {
        PlaceIcon.Home -> Res.string.location_reminders_any_place_in_sentence_home
        PlaceIcon.FamilyHome -> Res.string.location_reminders_any_place_in_sentence_family_home
        PlaceIcon.School -> Res.string.location_reminders_any_place_in_sentence_school
        PlaceIcon.Work -> Res.string.location_reminders_any_place_in_sentence_work
        PlaceIcon.Sport -> Res.string.location_reminders_any_place_in_sentence_sport
        PlaceIcon.Swimming -> Res.string.location_reminders_any_place_in_sentence_swimming
        PlaceIcon.Shopping -> Res.string.location_reminders_any_place_in_sentence_shopping
        PlaceIcon.Pin -> Res.string.location_places_icons_pin
    }

/** "No shopping places left". */
private fun noPlaceLeftText(icon: PlaceIcon): StringResource =
    when (icon) {
        PlaceIcon.Home -> Res.string.location_reminders_no_place_left_home
        PlaceIcon.FamilyHome -> Res.string.location_reminders_no_place_left_family_home
        PlaceIcon.School -> Res.string.location_reminders_no_place_left_school
        PlaceIcon.Work -> Res.string.location_reminders_no_place_left_work
        PlaceIcon.Sport -> Res.string.location_reminders_no_place_left_sport
        PlaceIcon.Swimming -> Res.string.location_reminders_no_place_left_swimming
        PlaceIcon.Shopping -> Res.string.location_reminders_no_place_left_shopping
        PlaceIcon.Pin -> Res.string.location_places_icons_pin
    }

private const val TOO_MANY_REMINDERS_PROBLEM = "/problems/too-many-reminders"
private const val MEMBER_NOT_ALLOWED_PROBLEM = "/problems/location-member-not-allowed"
private const val LINK_NOT_AVAILABLE_REASON = "link-not-available"
