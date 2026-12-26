package com.nothomealone.calendar.ui.event

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import com.nothomealone.calendar.view.EVENT_PLACE_MAX_LENGTH
import com.nothomealone.calendar.view.EventDraft
import com.nothomealone.calendar.view.PlaceKind
import com.nothomealone.calendar.view.hasPlace
import com.nothomealone.calendar.view.wallClockPlus
import com.nothomealone.calendar.view.withPlaceKind
import com.nothomealone.calendar.view.withPlaceLink
import com.nothomealone.calendar.view.withPlaceText
import com.nothomealone.calendar.view.withStart
import com.nothomealone.modules.PlacePickerSlot
import com.nothomealone.profile.timeZonePanel
import com.nothomealone.repeat.repeatPanel
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_birthdays_screen_date
import com.nothomealone.resources.calendar_form_mobile_ends
import com.nothomealone.resources.calendar_form_mobile_starts
import com.nothomealone.resources.calendar_form_panel_set_reminders
import com.nothomealone.shell.placepicker.placePanel
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.dateTimePanel
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.LocalTime
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** How long after its start an event's end is offered, in minutes. */
private val UsualLengths = listOf(30L, 60L, 90L, 120L, 180L, 240L)

/** The times an end on a later day than the start is offered at. */
private val UsualEnds = listOf(8, 10, 12, 15, 18, 21).map { LocalTime(it, 0) }

/** The panel of [picker] over the event form: what is set goes into the draft of [viewModel], and both return to the form. */
@Composable
internal fun eventPickerPanel(
    picker: EventPicker,
    fields: EventFormFields,
    uiState: EventFormUiState,
    viewModel: EventFormViewModel,
    placePicker: PlacePickerSlot?,
): DockPanel {
    val draft = uiState.draft

    fun set(change: EventDraft.() -> EventDraft) {
        viewModel.onDraftChange(change)
        fields.closePicker()
    }
    return when (picker) {
        EventPicker.Starts -> {
            startsPanel(
                draft = draft,
                today = uiState.today,
                onSet = ::set,
                onClose = fields::closePicker,
                title = if (fields.onlyBirthday) Res.string.calendar_birthdays_screen_date else Res.string.calendar_form_mobile_starts,
            )
        }

        EventPicker.Ends -> {
            endsPanel(draft, uiState.today, onSet = ::set, onClose = fields::closePicker)
        }

        EventPicker.Reminders -> {
            reminderPicksPanel(
                kind = uiState.reminderKind,
                now = uiState.reminders,
                save = stringResource(Res.string.calendar_form_panel_set_reminders),
                asksBeforeClosing = false,
                onSave = { reminders ->
                    viewModel.onRemindersChange(reminders)
                    fields.closePicker()
                },
                onClose = fields::closePicker,
            )
        }

        EventPicker.Repeat -> {
            repeatPanel(
                key = "event-repeat",
                repeat = draft.repeat,
                firstDate = draft.startDate,
                today = uiState.today,
                onSet = { repeat -> set { copy(repeat = repeat) } },
                onClose = fields::closePicker,
                onFirstDate = true,
            )
        }

        EventPicker.Place -> {
            placePanel(
                key = "event-place",
                written = draft.place.takeIf { draft.placeKind == PlaceKind.Text }.orEmpty(),
                picker = placePicker,
                maxLength = EVENT_PLACE_MAX_LENGTH,
                onWrite = { text -> set { withPlaceText(text) } },
                onPick = { place ->
                    fields.placeName = place.name
                    val link = place.link
                    set {
                        if (link == null) {
                            withPlaceText(place.text.take(EVENT_PLACE_MAX_LENGTH))
                        } else {
                            withPlaceKind(PlaceKind.Link).withPlaceLink(link)
                        }
                    }
                },
                onRemove = if (draft.hasPlace) ({ set { withPlaceText("") } }) else null,
                onClose = fields::closePicker,
            )
        }

        EventPicker.TimeZone -> {
            timeZonePanel(
                key = "event-time-zone",
                timeZone = draft.timeZone,
                familyTimeZone = uiState.familyZone,
                now = remember { viewModel.clock.now() },
                onPick = { zone -> set { copy(timeZone = zone) } },
                onClose = fields::closePicker,
            )
        }
    }
}

/** Picks when the event of [draft] starts; its end moves along. */
@Composable
internal fun startsPanel(
    draft: EventDraft,
    today: LocalDate,
    onSet: (EventDraft.() -> EventDraft) -> Unit,
    onClose: () -> Unit,
    title: StringResource = Res.string.calendar_form_mobile_starts,
): DockPanel =
    dateTimePanel(
        key = "event-starts",
        title = stringResource(title),
        date = draft.startDate,
        time = draft.startTime.takeUnless { draft.allDay },
        today = today,
        onSet = { date, time -> onSet { withStart(date, time ?: startTime) } },
        onClose = onClose,
    )

/** Picks when the event of [draft] ends, from the day it starts. */
@Composable
internal fun endsPanel(
    draft: EventDraft,
    today: LocalDate,
    onSet: (EventDraft.() -> EventDraft) -> Unit,
    onClose: () -> Unit,
): DockPanel =
    dateTimePanel(
        key = "event-ends",
        title = stringResource(Res.string.calendar_form_mobile_ends),
        date = draft.endDate,
        time = draft.endTime.takeUnless { draft.allDay },
        today = today,
        onSet = { date, time -> onSet { copy(endDate = date, endTime = time ?: endTime) } },
        onClose = onClose,
        minDate = draft.startDate,
        timesOn = { date -> endTimesOn(date, draft) },
    )

/** On the day the event starts, the usual lengths after its start; on a later one, usual times of day. */
private fun endTimesOn(
    date: LocalDate,
    draft: EventDraft,
): List<LocalTime> {
    if (date != draft.startDate) return UsualEnds
    val start = LocalDateTime(draft.startDate, draft.startTime)
    return UsualLengths.map { wallClockPlus(start, it) }.filter { it.date == date }.map { it.time }
}
