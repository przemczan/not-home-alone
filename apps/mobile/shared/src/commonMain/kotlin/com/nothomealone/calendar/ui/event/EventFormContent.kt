package com.nothomealone.calendar.ui.event

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.calendar.data.CalendarParticipant
import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.data.OWN_REMINDERS_MAX
import com.nothomealone.calendar.data.ReminderChoice
import com.nothomealone.calendar.data.ReminderKind
import com.nothomealone.calendar.ui.components.categoryName
import com.nothomealone.calendar.ui.components.reminderSettingText
import com.nothomealone.calendar.view.EARLIEST_BIRTH_YEAR
import com.nothomealone.calendar.view.EVENT_DESCRIPTION_MAX_LENGTH
import com.nothomealone.calendar.view.EVENT_TITLE_MAX_LENGTH
import com.nothomealone.calendar.view.EventDraft
import com.nothomealone.calendar.view.PlaceKind
import com.nothomealone.calendar.view.hasPlace
import com.nothomealone.calendar.view.reminderChoicesFor
import com.nothomealone.calendar.view.sameChoiceAs
import com.nothomealone.calendar.view.withAllDay
import com.nothomealone.calendar.view.withCategory
import com.nothomealone.calendar.view.withParticipant
import com.nothomealone.calendar.view.withReminder
import com.nothomealone.links.moduleLinkLabel
import com.nothomealone.members.Member
import com.nothomealone.repeat.repeatSummaryText
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_birthdays_screen_date
import com.nothomealone.resources.calendar_birthdays_screen_whose
import com.nothomealone.resources.calendar_form_all_day
import com.nothomealone.resources.calendar_form_birth_year
import com.nothomealone.resources.calendar_form_birth_year_hint
import com.nothomealone.resources.calendar_form_birth_year_not_allowed
import com.nothomealone.resources.calendar_form_category
import com.nothomealone.resources.calendar_form_description
import com.nothomealone.resources.calendar_form_ends_before_start
import com.nothomealone.resources.calendar_form_mobile_ends
import com.nothomealone.resources.calendar_form_mobile_starts
import com.nothomealone.resources.calendar_form_needs_title
import com.nothomealone.resources.calendar_form_panel_add_description
import com.nothomealone.resources.calendar_form_panel_add_more
import com.nothomealone.resources.calendar_form_panel_other_reminder
import com.nothomealone.resources.calendar_form_panel_title
import com.nothomealone.resources.calendar_form_panel_year_example
import com.nothomealone.resources.calendar_form_participant_not_allowed
import com.nothomealone.resources.calendar_form_participants
import com.nothomealone.resources.calendar_form_participants_private
import com.nothomealone.resources.calendar_form_place
import com.nothomealone.resources.calendar_form_place_link_not_available
import com.nothomealone.resources.calendar_form_private
import com.nothomealone.resources.calendar_form_private_hint
import com.nothomealone.resources.calendar_form_repeat_not_on_start
import com.nothomealone.resources.calendar_form_time_zone
import com.nothomealone.resources.calendar_reminders_mine_title
import com.nothomealone.resources.common_repeat_label
import com.nothomealone.resources.ic_cake
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.ic_file_text
import com.nothomealone.resources.ic_flag
import com.nothomealone.resources.ic_globe
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_repeat
import com.nothomealone.resources.ic_sun
import com.nothomealone.resources.ic_tag
import com.nothomealone.text.shortDayAndMonth
import com.nothomealone.today.greetingName
import com.nothomealone.ui.components.AddMoreChip
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.ChipGroup
import com.nothomealone.ui.components.ChipRow
import com.nothomealone.ui.components.ChoiceChip
import com.nothomealone.ui.components.DetailRow
import com.nothomealone.ui.components.OptionSwitchRow
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelNameField
import com.nothomealone.ui.components.PanelTextField
import com.nothomealone.ui.components.ValueRow
import com.nothomealone.ui.components.clockText
import com.nothomealone.ui.theme.memberColor
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

private const val YEAR_LENGTH = 4

/** An hour and a day before a timed event. */
private val UsualMinutesBefore = setOf(60, 1440)

/** The form's fields as drawn in its panel: what most events need, then what was added, then what still can be. */
@Composable
internal fun EventFormFieldsContent(
    fields: EventFormFields,
    uiState: EventFormUiState,
    viewModel: EventFormViewModel,
) {
    // No Done that makes the event: the keyboard's only puts itself away, as the day is still to be set.
    PanelNameField(
        state = fields.title,
        placeholder =
            stringResource(if (fields.onlyBirthday) Res.string.calendar_birthdays_screen_whose else Res.string.calendar_form_panel_title),
        maxLength = EVENT_TITLE_MAX_LENGTH,
        focusOnOpen = fields.focusesTitle,
        modifier = Modifier.testTag("event-form-title"),
    )
    FieldError(uiState, EventFieldError.NeedsTitle, Res.string.calendar_form_needs_title)
    if (fields.onlyBirthday) {
        ValueRow(
            label = stringResource(Res.string.calendar_birthdays_screen_date),
            icon = Res.drawable.ic_cake,
            values = moment(uiState.draft.startDate, uiState.draft.startTime, uiState.today, uiState.draft.allDay),
            onClick = { fields.open(EventPicker.Starts) },
            modifier = Modifier.testTag("event-form-starts"),
        )
        BirthYear(fields, uiState)
        return
    }
    WhenFields(
        draft = uiState.draft,
        today = uiState.today,
        endsBeforeStart = EventFieldError.EndsBeforeStart in uiState.errors,
        onOpen = fields::open,
        onDraftChange = viewModel::onDraftChange,
    )
    TakingPart(uiState, viewModel)
    if (uiState.isNew) ReminderChoices(uiState, viewModel, onOther = { fields.open(EventPicker.Reminders) })
    SetExtras(fields, uiState, viewModel)
    AddMore(fields, uiState, viewModel)
}

@Composable
private fun FieldError(
    uiState: EventFormUiState,
    error: EventFieldError,
    text: StringResource,
) {
    if (error in uiState.errors) PanelError(stringResource(text))
}

/** When the event of [draft] is: its start, its end and whether it lasts all day. */
@Composable
internal fun WhenFields(
    draft: EventDraft,
    today: LocalDate,
    endsBeforeStart: Boolean,
    onOpen: (EventPicker) -> Unit,
    onDraftChange: (EventDraft.() -> EventDraft) -> Unit,
) {
    ValueRow(
        label = stringResource(Res.string.calendar_form_mobile_starts),
        icon = Res.drawable.ic_clock,
        values = moment(draft.startDate, draft.startTime, today, draft.allDay),
        onClick = { onOpen(EventPicker.Starts) },
        modifier = Modifier.testTag("event-form-starts"),
    )
    ValueRow(
        label = stringResource(Res.string.calendar_form_mobile_ends),
        icon = Res.drawable.ic_flag,
        values = moment(draft.endDate, draft.endTime, today, draft.allDay),
        onClick = { onOpen(EventPicker.Ends) },
        modifier = Modifier.testTag("event-form-ends"),
    )
    if (endsBeforeStart) PanelError(stringResource(Res.string.calendar_form_ends_before_start))
    OptionSwitchRow(
        text = stringResource(Res.string.calendar_form_all_day),
        icon = Res.drawable.ic_sun,
        checked = draft.allDay,
        onCheckedChange = { allDay -> onDraftChange { withAllDay(allDay) } },
        modifier = Modifier.testTag("event-form-all-day"),
    )
}

@Composable
private fun moment(
    date: LocalDate,
    time: LocalTime,
    today: LocalDate,
    allDay: Boolean,
): List<String> = listOfNotNull(shortDayAndMonth(date, today), clockText(time).takeUnless { allDay })

/** The members who may take part; on a private event, the member alone. */
@Composable
private fun TakingPart(
    uiState: EventFormUiState,
    viewModel: EventFormViewModel,
) {
    val draft = uiState.draft
    PanelLabel(stringResource(Res.string.calendar_form_participants))
    ParticipantChips(
        participants = uiState.participants,
        members = uiState.members,
        chosenIds = draft.participantIds,
        onChosenChange = { memberId, chosen -> viewModel.onDraftChange { withParticipant(memberId, chosen) } },
        mayChoose = { memberId -> !draft.private || memberId == uiState.memberId },
    )
    FieldError(uiState, EventFieldError.ParticipantNotAllowed, Res.string.calendar_form_participant_not_allowed)
    if (draft.private) PanelHint(stringResource(Res.string.calendar_form_participants_private))
}

/** A chip for each of [participants], in their colours as [members] has them. */
@Composable
internal fun ParticipantChips(
    participants: List<CalendarParticipant>,
    members: List<Member>,
    chosenIds: List<String>,
    onChosenChange: (memberId: String, chosen: Boolean) -> Unit,
    mayChoose: (memberId: String) -> Boolean = { true },
) {
    ChipGroup {
        participants.forEach { participant ->
            val member = members.find { it.id == participant.memberId }
            ChoiceChip(
                text = greetingName(participant.displayName),
                selected = participant.memberId in chosenIds,
                onSelectedChange = { chosen -> onChosenChange(participant.memberId, chosen) },
                enabled = mayChoose(participant.memberId),
                leading = {
                    Avatar(
                        name = participant.displayName,
                        color = memberColor(member?.colour),
                        size = AvatarSize.Xs,
                        photoUrl = member?.avatarUrl,
                    )
                },
            )
        }
    }
}

/** What most people pick, and what the member has now; "Other" opens the rest. Everyone else gets their own default. */
@Composable
private fun ReminderChoices(
    uiState: EventFormUiState,
    viewModel: EventFormViewModel,
    onOther: () -> Unit,
) {
    val chosen = uiState.reminders
    PanelLabel(stringResource(Res.string.calendar_reminders_mine_title))
    ChipGroup {
        reminderChoicesFor(uiState.reminderKind).forEach { offered ->
            val own = chosen.find { it.sameChoiceAs(offered) }
            if (own != null || offered in usualReminders(uiState.reminderKind)) {
                ChoiceChip(
                    text = reminderSettingText(own ?: offered),
                    selected = own != null,
                    onSelectedChange = { viewModel.onRemindersChange(chosen.withReminder(offered, it)) },
                    enabled = own != null || chosen.size < OWN_REMINDERS_MAX,
                )
            }
        }
        AddMoreChip(
            text = stringResource(Res.string.calendar_form_panel_other_reminder),
            onClick = onOther,
            modifier = Modifier.testTag("event-form-other-reminder"),
        )
    }
}

private fun usualReminders(kind: ReminderKind): List<ReminderChoice> =
    reminderChoicesFor(kind).filter { choice ->
        when (choice) {
            is ReminderChoice.Timed -> choice.minutesBefore in UsualMinutesBefore
            is ReminderChoice.Day -> choice.daysBefore <= 1
        }
    }

/** The fields of "Add more" that hold something, or were just added. */
@Composable
private fun SetExtras(
    fields: EventFormFields,
    uiState: EventFormUiState,
    viewModel: EventFormViewModel,
) {
    val draft = uiState.draft
    if (draft.hasPlace) {
        DetailRow(
            text = placeText(draft, fields, uiState),
            icon = Res.drawable.ic_map_pin,
            supporting = stringResource(Res.string.calendar_form_place),
            onClick = { fields.open(EventPicker.Place) },
            modifier = Modifier.testTag("event-form-place"),
        )
    }
    FieldError(uiState, EventFieldError.PlaceLinkNotAvailable, Res.string.calendar_form_place_link_not_available)
    draft.repeat?.let { repeat ->
        DetailRow(
            text = repeatSummaryText(repeat),
            icon = Res.drawable.ic_repeat,
            supporting = stringResource(Res.string.common_repeat_label),
            onClick = { fields.open(EventPicker.Repeat) },
            modifier = Modifier.testTag("event-form-repeat"),
        )
    }
    FieldError(uiState, EventFieldError.RepeatNotOnStart, Res.string.calendar_form_repeat_not_on_start)
    if (fields.showsTimeZone(uiState)) {
        DetailRow(
            text = draft.timeZone,
            icon = Res.drawable.ic_globe,
            supporting = stringResource(Res.string.calendar_form_time_zone),
            onClick = { fields.open(EventPicker.TimeZone) },
            modifier = Modifier.testTag("event-form-time-zone"),
        )
    }
    if (fields.showsPrivate(uiState)) {
        OptionSwitchRow(
            text = stringResource(Res.string.calendar_form_private),
            icon = Res.drawable.ic_lock,
            checked = draft.private,
            onCheckedChange = viewModel::onPrivateChange,
            supporting = stringResource(Res.string.calendar_form_private_hint),
            modifier = Modifier.testTag("event-form-private"),
        )
    }
    if (fields.showsCategory(draft)) CategoryFields(fields, uiState, viewModel)
    if (fields.showsDescription()) {
        val label = stringResource(Res.string.calendar_form_description)
        PanelLabel(label)
        PanelTextField(
            state = fields.description,
            label = label,
            placeholder = stringResource(Res.string.calendar_form_panel_add_description),
            maxLength = EVENT_DESCRIPTION_MAX_LENGTH,
            focusOnOpen = fields.focusesDescription,
        )
    }
}

/** The place in words: as written, or the name of the one picked. */
@Composable
private fun placeText(
    draft: EventDraft,
    fields: EventFormFields,
    uiState: EventFormUiState,
): String =
    if (draft.placeKind == PlaceKind.Text) {
        draft.place
    } else {
        uiState.eventPlaceLink?.takeIf { draft.keepsEventLink }?.let { moduleLinkLabel(it) } ?: fields.placeName.orEmpty()
    }

/** The categories, the one the form opened with first so it is in sight, and a Birthday's year of birth. */
@Composable
private fun CategoryFields(
    fields: EventFormFields,
    uiState: EventFormUiState,
    viewModel: EventFormViewModel,
) {
    PanelLabel(stringResource(Res.string.calendar_form_category))
    ChipRow {
        (listOf(fields.openedCategory) + EventCategory.entries).distinct().forEach { category ->
            ChoiceChip(
                text = stringResource(categoryName(category)),
                selected = category == uiState.draft.category,
                onSelectedChange = { viewModel.onDraftChange { withCategory(category, uiState.isNew) } },
                onlyOne = true,
            )
        }
    }
    if (uiState.draft.category == EventCategory.Birthday) BirthYear(fields, uiState)
}

/** A Birthday's year of birth, which says how old they turn. */
@Composable
private fun BirthYear(
    fields: EventFormFields,
    uiState: EventFormUiState,
) {
    val label = stringResource(Res.string.calendar_form_birth_year)
    PanelLabel(label)
    PanelTextField(
        state = fields.birthYear,
        label = label,
        placeholder = stringResource(Res.string.calendar_form_panel_year_example),
        maxLength = YEAR_LENGTH,
        digitsOnly = true,
        modifier = Modifier.testTag("event-form-birth-year"),
    )
    if (EventFieldError.BirthYearNotAllowed in uiState.errors) {
        PanelError(stringResource(Res.string.calendar_form_birth_year_not_allowed, EARLIEST_BIRTH_YEAR.toString()))
    } else {
        PanelHint(stringResource(Res.string.calendar_form_birth_year_hint))
    }
}

private class AddMoreChoice(
    val label: StringResource,
    val icon: DrawableResource,
    val offered: Boolean,
    val onAdd: () -> Unit,
)

/** What the form doesn't show yet; nothing once all of it does. */
@Composable
private fun AddMore(
    fields: EventFormFields,
    uiState: EventFormUiState,
    viewModel: EventFormViewModel,
) {
    val draft = uiState.draft
    val choices =
        listOf(
            AddMoreChoice(Res.string.calendar_form_place, Res.drawable.ic_map_pin, !draft.hasPlace) { fields.open(EventPicker.Place) },
            AddMoreChoice(Res.string.common_repeat_label, Res.drawable.ic_repeat, draft.repeat == null) {
                fields.open(EventPicker.Repeat)
            },
            AddMoreChoice(Res.string.calendar_form_description, Res.drawable.ic_file_text, !fields.showsDescription()) {
                fields.add(EventExtra.Description)
            },
            AddMoreChoice(Res.string.calendar_form_category, Res.drawable.ic_tag, !fields.showsCategory(draft)) {
                fields.add(EventExtra.Category)
            },
            AddMoreChoice(Res.string.calendar_form_private, Res.drawable.ic_lock, uiState.isNew && !fields.showsPrivate(uiState)) {
                fields.add(EventExtra.Private)
                viewModel.onPrivateChange(true)
            },
            AddMoreChoice(Res.string.calendar_form_time_zone, Res.drawable.ic_globe, !draft.allDay && !fields.showsTimeZone(uiState)) {
                fields.open(EventPicker.TimeZone)
            },
        ).filter { it.offered }
    if (choices.isEmpty()) return
    PanelLabel(stringResource(Res.string.calendar_form_panel_add_more))
    ChipGroup {
        choices.forEach { AddMoreChip(text = stringResource(it.label), icon = it.icon, onClick = it.onAdd) }
    }
}

/** The zone of the form's times shows when it isn't the family's, or when the screen shows its times in another. */
private fun EventFormFields.showsTimeZone(uiState: EventFormUiState): Boolean =
    !uiState.draft.allDay && (uiState.draft.timeZone != uiState.familyZone || shownZone != uiState.familyZone)

/** Only a new event can be made private; one shared stays so. */
private fun EventFormFields.showsPrivate(uiState: EventFormUiState): Boolean =
    uiState.isNew && (EventExtra.Private in added || uiState.draft.private)

private fun EventFormFields.showsCategory(draft: EventDraft): Boolean =
    EventExtra.Category in added || openedCategory != EventCategory.Event || draft.category != EventCategory.Event

private fun EventFormFields.showsDescription(): Boolean = EventExtra.Description in added
