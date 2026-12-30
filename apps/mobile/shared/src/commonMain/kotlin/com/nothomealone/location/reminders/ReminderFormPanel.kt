package com.nothomealone.location.reminders

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import com.nothomealone.links.moduleLinkLabel
import com.nothomealone.location.data.PlaceIcon
import com.nothomealone.location.data.ReminderMoment
import com.nothomealone.location.data.ReminderPlace
import com.nothomealone.location.data.ReminderRepeat
import com.nothomealone.location.places.drawable
import com.nothomealone.location.sharing.MemberAvatar
import com.nothomealone.location.sharing.QuietCallout
import com.nothomealone.location.sharing.YourLocationMode
import com.nothomealone.location.ui.untilText
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_bell_plus
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_info
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_pause
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_rotate_ccw
import com.nothomealone.resources.location_location_switch_off
import com.nothomealone.resources.location_location_switch_paused_until
import com.nothomealone.resources.location_location_switch_reminder_form_off
import com.nothomealone.resources.location_location_switch_reminder_form_paused
import com.nothomealone.resources.location_location_switch_turn_on_confirm_now
import com.nothomealone.resources.location_notifications_arrived_body
import com.nothomealone.resources.location_phone_places_not_loaded
import com.nothomealone.resources.location_phone_reminders_any_of_kind
import com.nothomealone.resources.location_phone_reminders_one_place
import com.nothomealone.resources.location_phone_reminders_use_place
import com.nothomealone.resources.location_phone_reminders_what_to_remember
import com.nothomealone.resources.location_reminders_form_already_there
import com.nothomealone.resources.location_reminders_form_already_there_other
import com.nothomealone.resources.location_reminders_form_how_often
import com.nothomealone.resources.location_reminders_form_kind_places
import com.nothomealone.resources.location_reminders_form_missed
import com.nothomealone.resources.location_reminders_form_new_title
import com.nothomealone.resources.location_reminders_form_not_told
import com.nothomealone.resources.location_reminders_form_only_you
import com.nothomealone.resources.location_reminders_form_other_arrives
import com.nothomealone.resources.location_reminders_form_other_leaves
import com.nothomealone.resources.location_reminders_form_people_failed
import com.nothomealone.resources.location_reminders_form_person_required
import com.nothomealone.resources.location_reminders_form_remind_when
import com.nothomealone.resources.location_reminders_form_save
import com.nothomealone.resources.location_reminders_form_set
import com.nothomealone.resources.location_reminders_form_set_again
import com.nothomealone.resources.location_reminders_form_someone_arrives
import com.nothomealone.resources.location_reminders_form_someone_leaves
import com.nothomealone.resources.location_reminders_form_text_required
import com.nothomealone.resources.location_reminders_form_title
import com.nothomealone.resources.location_reminders_form_view_only
import com.nothomealone.resources.location_reminders_form_where
import com.nothomealone.resources.location_reminders_form_where_placeholder
import com.nothomealone.resources.location_reminders_form_where_required
import com.nothomealone.resources.location_reminders_form_you
import com.nothomealone.resources.location_reminders_form_you_are_there
import com.nothomealone.resources.location_reminders_form_you_arrive
import com.nothomealone.resources.location_reminders_form_you_leave
import com.nothomealone.resources.location_reminders_no_places_add
import com.nothomealone.resources.location_reminders_no_places_body
import com.nothomealone.resources.location_reminders_no_places_title
import com.nothomealone.resources.location_reminders_nobody_body
import com.nothomealone.resources.location_reminders_nobody_title
import com.nothomealone.resources.location_reminders_repeats_every_time
import com.nothomealone.resources.location_reminders_repeats_once
import com.nothomealone.time.deviceTimeZone
import com.nothomealone.ui.components.ActiveFilterChip
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.CalloutRow
import com.nothomealone.ui.components.ChipGroup
import com.nothomealone.ui.components.ChoiceChip
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelNameField
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PartLoading
import com.nothomealone.ui.components.PickRow
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.components.ValueRow
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/**
 * The reminder's [form] in the dock's panel, for the reminders' screen and for "Remind me at a place": what to remember,
 * the linked item, who arrives or leaves, where, and how often. The place opens in a panel over it, which leads to a
 * new place with [onAddPlace], where there is a way to it. With changes it asks before it closes. A reminder about the
 * member says that it waits for their [location] while that is off or paused; [onTurnOnNow] saves it first.
 */
@Composable
internal fun reminderFormPanel(
    form: ReminderForm,
    family: ReminderFamily,
    now: Instant,
    onSave: () -> Unit,
    onClose: () -> Unit,
    location: RemindersLocation? = null,
    onTurnOnNow: () -> Unit = {},
    timeZone: TimeZone = deviceTimeZone(),
    onAddPlace: (() -> Unit)? = null,
): DockPanel {
    if (form.pickingPlace) return reminderPlacePanel(form, family, onAddPlace)
    val isNew = form.reminder == null
    return DockPanel(
        key = "reminder-form",
        title = stringResource(if (isNew) Res.string.location_reminders_form_new_title else Res.string.location_reminders_form_title),
        onClose = onClose,
        hasUnsavedChanges = form.hasChanges,
        scroll = form.scroll,
        row = {
            DockButtonRow(
                text =
                    stringResource(
                        when {
                            isNew -> Res.string.location_reminders_form_set
                            form.came -> Res.string.location_reminders_form_set_again
                            else -> Res.string.location_reminders_form_save
                        },
                    ),
                icon =
                    when {
                        isNew -> Res.drawable.ic_bell_plus
                        form.came -> Res.drawable.ic_rotate_ccw
                        else -> Res.drawable.ic_check
                    },
                onClick = onSave,
                busy = form.saving,
                modifier = Modifier.testTag("reminder-form-save"),
            )
        },
    ) {
        WhatToRemember(form.text, form.textMissing, focusOnOpen = remember(form) { form.text.text.isEmpty() })
        LinkedItem(form)
        Who(form, family)
        Moment(form, family)
        Where(form, family)
        AlreadyThere(form, family, now)
        if (location != null && form.isAboutMe(family)) WaitsForLocation(form, location, now, timeZone, onTurnOnNow)
        HowOften(form)
        PanelHint(formHint(form, family))
        form.failure?.let { PanelError(stringResource(reminderFailureText(it))) }
    }
}

@Composable
private fun WhatToRemember(
    text: TextFieldState,
    missing: Boolean,
    focusOnOpen: Boolean,
) {
    PanelNameField(
        state = text,
        placeholder = stringResource(Res.string.location_phone_reminders_what_to_remember),
        maxLength = REMINDER_TEXT_MAX_LENGTH,
        focusOnOpen = focusOnOpen,
        wraps = true,
        modifier = Modifier.testTag("reminder-form-text"),
    )
    if (missing) PanelError(stringResource(Res.string.location_reminders_form_text_required))
}

/** The item it is linked to, which can only be taken off here. */
@Composable
private fun LinkedItem(form: ReminderForm) {
    if (!form.linked) return
    val title = form.item?.title ?: form.reminder?.link?.let { moduleLinkLabel(it) } ?: return
    ChipGroup { ActiveFilterChip(text = title, onRemove = form::removeLink) }
}

@Composable
private fun Who(
    form: ReminderForm,
    family: ReminderFamily,
) {
    PanelLabel(stringResource(Res.string.location_reminders_form_remind_when))
    if (form.nobodyToChoose(family)) {
        InfoRow(stringResource(Res.string.location_reminders_nobody_title), stringResource(Res.string.location_reminders_nobody_body))
    }
    val picked = form.memberId(family)
    ChipGroup {
        form.candidates(family).forEach { member ->
            ChoiceChip(
                text = if (member.id == family.meId) stringResource(Res.string.location_reminders_form_you) else member.displayName,
                selected = member.id == picked,
                onSelectedChange = { form.onMember(member.id) },
                onlyOne = true,
                leading = { MemberAvatar(member, AvatarSize.Xs) },
                modifier = Modifier.testTag("reminder-form-member-${member.id}"),
            )
        }
    }
    when {
        family.failed && family.onMap == null -> PanelError(stringResource(Res.string.location_reminders_form_people_failed))
        form.personMissing(family) -> PanelError(stringResource(Res.string.location_reminders_form_person_required))
    }
}

@Composable
private fun Moment(
    form: ReminderForm,
    family: ReminderFamily,
) {
    val label = stringResource(Res.string.location_reminders_form_remind_when)
    val name = form.memberId(family)?.let(family::nameOf).orEmpty()

    @Composable
    fun words(
        you: StringResource,
        other: StringResource,
        someone: StringResource,
    ): String =
        when {
            form.isAboutMe(family) -> stringResource(you)
            name.isEmpty() -> stringResource(someone)
            else -> stringResource(other, name)
        }
    val arrives =
        words(
            Res.string.location_reminders_form_you_arrive,
            Res.string.location_reminders_form_other_arrives,
            Res.string.location_reminders_form_someone_arrives,
        )
    val leaves =
        words(
            Res.string.location_reminders_form_you_leave,
            Res.string.location_reminders_form_other_leaves,
            Res.string.location_reminders_form_someone_leaves,
        )
    SegmentedControl(
        options = ReminderMoment.entries,
        selected = form.moment,
        onSelectedChange = { form.moment = it },
        optionLabel = { if (it == ReminderMoment.Arrive) arrives else leaves },
        modifier = Modifier.semantics { contentDescription = label },
    )
}

@Composable
private fun Where(
    form: ReminderForm,
    family: ReminderFamily,
) {
    val place = form.place
    ValueRow(
        label = stringResource(Res.string.location_reminders_form_where),
        icon = (place?.let { reminderPlaceIcon(it, family) } ?: PlaceIcon.Pin).drawable,
        values =
            listOf(place?.let { reminderPlaceText(it, family) } ?: stringResource(Res.string.location_reminders_form_where_placeholder)),
        onClick = { form.pickingPlace = true },
        modifier = Modifier.testTag("reminder-form-where"),
    )
    if (form.placeMissing(family)) PanelError(stringResource(Res.string.location_reminders_form_where_required))
}

/** Whoever it is about is there now, so it comes the next time they arrive. */
@Composable
private fun AlreadyThere(
    form: ReminderForm,
    family: ReminderFamily,
    now: Instant,
) {
    val place = form.alreadyAt(family, now) ?: return
    if (form.isAboutMe(family)) {
        InfoRow(
            stringResource(Res.string.location_reminders_form_you_are_there, place),
            stringResource(Res.string.location_reminders_form_already_there),
        )
    } else {
        val name = family.nameOf(form.memberId(family).orEmpty())
        InfoRow(
            stringResource(Res.string.location_notifications_arrived_body, name, place),
            stringResource(Res.string.location_reminders_form_already_there_other, name),
        )
    }
}

/** That it waits for the member's location: until the pause ends, or until the question that follows saving it. */
@Composable
private fun WaitsForLocation(
    form: ReminderForm,
    location: RemindersLocation,
    now: Instant,
    timeZone: TimeZone,
    onTurnOnNow: () -> Unit,
) {
    val pausedUntil = location.pausedUntil
    when {
        pausedUntil != null -> {
            QuietCallout(
                title = stringResource(Res.string.location_location_switch_paused_until, untilText(pausedUntil, now, timeZone)),
                text = stringResource(Res.string.location_location_switch_reminder_form_paused),
                icon = Res.drawable.ic_pause,
                action = if (location.mayTurnOn) stringResource(Res.string.location_location_switch_turn_on_confirm_now) else null,
                onClick = if (location.mayTurnOn) onTurnOnNow else null,
            )
        }

        // One that waits already isn't followed by the question again.
        location.mode == YourLocationMode.Off && location.mayTurnOn && form.reminder?.waitsForOwnLocation != true -> {
            QuietCallout(
                title = stringResource(Res.string.location_location_switch_off),
                text = stringResource(Res.string.location_location_switch_reminder_form_off),
                icon = Res.drawable.ic_map_pin,
            )
        }
    }
}

@Composable
private fun InfoRow(
    title: String,
    text: String,
) = CalloutRow(title = title, text = text) { Icon(Res.drawable.ic_info, contentDescription = null) }

@Composable
private fun HowOften(form: ReminderForm) {
    val label = stringResource(Res.string.location_reminders_form_how_often)
    val names =
        mapOf(
            ReminderRepeat.Once to stringResource(Res.string.location_reminders_repeats_once),
            ReminderRepeat.EveryTime to stringResource(Res.string.location_reminders_repeats_every_time),
        )
    SegmentedControl(
        options = ReminderRepeat.entries,
        selected = form.repeat,
        onSelectedChange = { form.repeat = it },
        optionLabel = names::getValue,
        modifier = Modifier.semantics { contentDescription = label },
    )
}

/** Who else learns of it, or that a short stop may be missed. */
@Composable
private fun formHint(
    form: ReminderForm,
    family: ReminderFamily,
): String {
    val aboutMe = form.isAboutMe(family)
    val name = form.memberId(family)?.let(family::nameOf).orEmpty()
    return when {
        family.meId != null && !family.canEdit && form.reminder == null && !form.nobodyToChoose(family) -> {
            stringResource(Res.string.location_reminders_form_view_only)
        }

        !aboutMe && name.isNotEmpty() -> {
            stringResource(Res.string.location_reminders_form_not_told, name)
        }

        aboutMe && form.place != null -> {
            stringResource(Res.string.location_reminders_form_missed)
        }

        else -> {
            stringResource(Res.string.location_reminders_form_only_you)
        }
    }
}

/** Where it comes, over the form: any place of a kind, which counts those added later too, or one of the family's places. */
@Composable
private fun reminderPlacePanel(
    form: ReminderForm,
    family: ReminderFamily,
    onAddPlace: (() -> Unit)?,
): DockPanel {
    var picked by remember(form) { mutableStateOf(form.place) }
    val known = picked.let { it != null && reminderPlaceText(it, family) != null }
    val title = stringResource(Res.string.location_reminders_form_where)
    return DockPanel(
        key = "reminder-place",
        title = title,
        onClose = { form.pickingPlace = false },
        row = {
            DockButtonRow(
                text = stringResource(Res.string.location_phone_reminders_use_place),
                icon = Res.drawable.ic_check,
                enabled = known,
                onClick = {
                    form.place = picked
                    form.pickingPlace = false
                },
            )
        },
    ) {
        PanelTitle(title)
        val kinds = form.kinds(family)
        val places = family.places
        if (kinds.isNotEmpty()) {
            PanelLabel(stringResource(Res.string.location_phone_reminders_any_of_kind))
            kinds.forEach { (icon, count) ->
                val place = ReminderPlace.AnyOfKind(icon)
                PickRow(
                    text = stringResource(anyPlaceText(icon)),
                    supporting = pluralStringResource(Res.plurals.location_reminders_form_kind_places, count, count),
                    lead = { LeadTile(icon.drawable) },
                    picked = picked == place,
                    onPick = { picked = place },
                )
            }
        }
        when {
            places == null && family.failed -> {
                PanelError(stringResource(Res.string.location_phone_places_not_loaded))
            }

            places == null -> {
                PartLoading()
            }

            places.isEmpty() -> {
                InfoRow(
                    stringResource(Res.string.location_reminders_no_places_title),
                    stringResource(Res.string.location_reminders_no_places_body),
                )
            }

            else -> {
                if (kinds.isNotEmpty()) PanelLabel(stringResource(Res.string.location_phone_reminders_one_place))
                places.forEach { saved ->
                    val place = ReminderPlace.Saved(saved.id)
                    PickRow(
                        text = saved.name,
                        lead = { LeadTile(saved.icon.drawable) },
                        picked = picked == place,
                        onPick = { picked = place },
                    )
                }
            }
        }
        // The form keeps this picker open behind the new place, which then shows in it.
        onAddPlace?.let { OptionRow(stringResource(Res.string.location_reminders_no_places_add), Res.drawable.ic_plus, onClick = it) }
    }
}
