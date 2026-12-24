package com.nothomealone.chat.ui.poll

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.chat.data.PollChoice
import com.nothomealone.chat.data.PollLimits
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_poll_form_add_days_with_times
import com.nothomealone.resources.chat_poll_form_full
import com.nothomealone.resources.chat_poll_form_option
import com.nothomealone.resources.chat_poll_form_pick_days
import com.nothomealone.resources.chat_poll_form_save_option
import com.nothomealone.resources.chat_poll_form_set_days
import com.nothomealone.resources.chat_poll_form_twice
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelTextField
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.TakenTimes
import com.nothomealone.ui.components.dateTimePanel
import com.nothomealone.ui.components.daysPanel
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.LocalTime
import kotlinx.datetime.plus
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** When a poll's first day with a time starts: an evening, as most things a family votes on. */
private val FirstTime = LocalTime(18, 0)

/** The panel of [picker] over the poll's [form], to which both setting and closing it return. */
@Composable
internal fun pollPickerPanel(
    picker: PollFormPicker,
    form: PollForm,
    today: LocalDate,
): DockPanel {
    val close = { form.picker = null }
    return when (picker) {
        is PollFormPicker.Words -> {
            wordsPanel(picker, form, onClose = close)
        }

        PollFormPicker.Days -> {
            daysPanel(
                key = "poll-days",
                title = stringResource(Res.string.chat_poll_form_pick_days),
                days = form.options.filterIsInstance<PollChoice.Day>().mapTo(mutableSetOf()) { it.date },
                today = today,
                max = PollLimits.OPTIONS_MAX,
                fullNote = stringResource(Res.string.chat_poll_form_full, PollLimits.OPTIONS_MAX.toString()),
                setLabel = { count -> pluralStringResource(Res.plurals.chat_poll_form_set_days, count, count) },
                onSet = { days ->
                    form.setDays(days)
                    close()
                },
                onClose = close,
            )
        }

        is PollFormPicker.DayAndTime -> {
            dayAndTimePanel(picker, form, today, onClose = close)
        }
    }
}

/** A day with a time, starting at the one changed, or a day after the last one, at the same time. */
@Composable
private fun dayAndTimePanel(
    picker: PollFormPicker.DayAndTime,
    form: PollForm,
    today: LocalDate,
    onClose: () -> Unit,
): DockPanel {
    val index = picker.index
    val start =
        remember(picker) {
            val times = form.options.filterIsInstance<PollChoice.DayAndTime>().map { it.clock }
            index?.let(times::getOrNull)
                ?: times.lastOrNull()?.let { LocalDateTime(it.date.plus(1, DateTimeUnit.DAY), it.time) }
                ?: LocalDateTime(today.plus(1, DateTimeUnit.DAY), FirstTime)
        }

    fun choiceOf(
        date: LocalDate,
        time: LocalTime?,
    ) = PollChoice.DayAndTime(LocalDateTime(date, time ?: start.time))
    return dateTimePanel(
        key = "poll-time-$index",
        title =
            if (index == null) {
                stringResource(Res.string.chat_poll_form_add_days_with_times)
            } else {
                stringResource(Res.string.chat_poll_form_option, (index + 1).toString())
            },
        date = start.date,
        time = start.time,
        today = today,
        onSet = { date, time ->
            form.setDayAndTime(index, choiceOf(date, time))
            onClose()
        },
        onClose = onClose,
        taken =
            TakenTimes(
                stringResource(Res.string.chat_poll_form_twice),
            ) { date, time -> form.isTaken(choiceOf(date, time), except = index) },
    )
}

/** A text option's words to change; saved without any, it goes. */
@Composable
private fun wordsPanel(
    picker: PollFormPicker.Words,
    form: PollForm,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.chat_poll_form_option, (picker.index + 1).toString())
    val typed =
        picker.text.text
            .toString()
            .trim()
    var refused by remember(picker) { mutableStateOf<String?>(null) }
    return DockPanel(
        key = "poll-option-${picker.index}",
        title = title,
        onClose = onClose,
        hasUnsavedChanges = PollChoice.Words(typed) != form.options.getOrNull(picker.index),
        row = {
            DockButtonRow(
                text = stringResource(Res.string.chat_poll_form_save_option),
                onClick = {
                    if (form.isTaken(PollChoice.Words(typed), except = picker.index)) {
                        refused = typed
                    } else {
                        form.setText(picker.index, typed)
                        onClose()
                    }
                },
                modifier = Modifier.testTag("poll-option-save"),
            )
        },
    ) {
        PanelTitle(title)
        PanelTextField(
            state = picker.text,
            label = title,
            placeholder = title,
            maxLength = PollLimits.OPTION_MAX_LENGTH,
            focusOnOpen = true,
        )
        if (refused == typed) PanelError(stringResource(Res.string.chat_poll_form_twice))
    }
}
