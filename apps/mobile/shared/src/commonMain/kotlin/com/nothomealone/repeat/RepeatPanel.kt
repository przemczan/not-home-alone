package com.nothomealone.repeat

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_repeat_day_of_month
import com.nothomealone.resources.common_repeat_day_of_month_hint
import com.nothomealone.resources.common_repeat_day_of_month_on_start
import com.nothomealone.resources.common_repeat_doesnt_repeat
import com.nothomealone.resources.common_repeat_end_date
import com.nothomealone.resources.common_repeat_end_kinds_after
import com.nothomealone.resources.common_repeat_end_kinds_never
import com.nothomealone.resources.common_repeat_end_kinds_on
import com.nothomealone.resources.common_repeat_ends
import com.nothomealone.resources.common_repeat_interval
import com.nothomealone.resources.common_repeat_label
import com.nothomealone.resources.common_repeat_panel_ends_on
import com.nothomealone.resources.common_repeat_panel_set
import com.nothomealone.resources.common_repeat_panel_times
import com.nothomealone.resources.common_repeat_weekdays
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_flag
import com.nothomealone.resources.ic_repeat
import com.nothomealone.text.dateText
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.ChipGroup
import com.nothomealone.ui.components.ChoiceChip
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.QuantityRow
import com.nothomealone.ui.components.WeekdayPicker
import com.nothomealone.ui.components.dateTimePanel
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/**
 * How a task or an event repeats, in the dock's panel over the form that opened it: how often, on which days and
 * until when, with the rule in words under the title. It edits [repeat], null for one that doesn't, which opens on
 * weeks from [firstDate]'s weekday (a task's due date, an event's start); the last day can't be before it.
 * [onFirstDate] keeps the rule on the first date, as an event's is: its weekday stays picked and the day of the
 * month is its own. "Set the repeat" answers through [onSet], null for never; [onClose] returns with nothing set.
 * The last day is picked in a panel over this one.
 */
@Composable
fun repeatPanel(
    key: Any,
    repeat: Repeat?,
    firstDate: LocalDate,
    today: LocalDate,
    onSet: (Repeat?) -> Unit,
    onClose: () -> Unit,
    onFirstDate: Boolean = false,
): DockPanel {
    val form = remember(key, repeat, firstDate) { RepeatForm(repeat, firstDate) }
    var pickingEnd by remember(key) { mutableStateOf(false) }
    // The last day is far down the panel, which comes back there from picking it.
    val scroll = remember(key) { ScrollState(0) }
    if (pickingEnd) {
        return dateTimePanel(
            key = "$key-end",
            title = stringResource(Res.string.common_repeat_end_date),
            // The first date may have moved past the last day since it was set.
            date = maxOf(form.draft.endDate ?: firstDate, firstDate),
            time = null,
            today = today,
            onSet = { date, _ ->
                form.update(form.current().copy(ends = RepeatEndKind.On, endDate = date))
                pickingEnd = false
            },
            onClose = { pickingEnd = false },
            minDate = firstDate,
        )
    }
    val title = stringResource(Res.string.common_repeat_label)
    return DockPanel(
        key = key,
        title = title,
        onClose = onClose,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.common_repeat_panel_set),
                onClick = { onSet(form.current().toRepeat()) },
                modifier = Modifier.testTag("repeat-set"),
            )
        },
        scroll = scroll,
    ) {
        val rule = form.current().toRepeat()
        PanelTitle(title, supporting = rule?.let { repeatSummaryText(it) } ?: stringResource(Res.string.common_repeat_doesnt_repeat))
        UnitChips(form, firstDate)
        when (form.draft.unit) {
            null -> {
                return@DockPanel
            }

            RepeatUnit.Week -> {
                Interval(form, RepeatUnit.Week)
                PanelLabel(stringResource(Res.string.common_repeat_weekdays))
                WeekdayPicker(
                    picked = form.draft.weekdays,
                    onToggle = { form.update(form.current().toggleWeekday(it, kept = firstDate.dayOfWeek.takeIf { onFirstDate })) },
                )
            }

            RepeatUnit.Month -> {
                Interval(form, RepeatUnit.Month)
                DayOfMonth(form, onFirstDate)
            }

            RepeatUnit.Day, RepeatUnit.Year -> {
                Interval(form, checkNotNull(form.draft.unit))
            }
        }
        Ends(form, onPickEnd = { pickingEnd = true })
    }
}

@Composable
private fun UnitChips(
    form: RepeatForm,
    firstDate: LocalDate,
) = ChipGroup {
    (listOf(null) + RepeatUnit.entries).forEach { unit ->
        ChoiceChip(
            text = stringResource(unit?.let(::unitName) ?: Res.string.common_repeat_end_kinds_never),
            selected = unit == form.draft.unit,
            onSelectedChange = { if (unit != form.draft.unit) form.update(form.current().withUnit(unit, firstDate)) },
            onlyOne = true,
            modifier = Modifier.testTag("repeat-unit-${unit?.name ?: "Never"}"),
        )
    }
}

@Composable
private fun Interval(
    form: RepeatForm,
    unit: RepeatUnit,
) {
    val count = whole(form.interval.text.toString(), REPEAT_INTERVAL_MAX)
    NumberRow(
        form = form,
        label = stringResource(Res.string.common_repeat_interval),
        icon = Res.drawable.ic_repeat,
        state = form.interval,
        max = REPEAT_INTERVAL_MAX,
        supporting = pluralStringResource(intervalUnitName(unit), count),
    )
}

/** A monthly repeat's day, or only what it is when the repeat stays on the first date. */
@Composable
private fun DayOfMonth(
    form: RepeatForm,
    onFirstDate: Boolean,
) {
    if (onFirstDate) {
        PanelHint(stringResource(Res.string.common_repeat_day_of_month_on_start))
        return
    }
    NumberRow(
        form = form,
        label = stringResource(Res.string.common_repeat_day_of_month),
        icon = Res.drawable.ic_calendar,
        state = form.dayOfMonth,
        max = DAY_OF_MONTH_MAX,
        supporting = null,
    )
    PanelHint(stringResource(Res.string.common_repeat_day_of_month_hint))
}

@Composable
private fun NumberRow(
    form: RepeatForm,
    label: String,
    icon: DrawableResource,
    state: TextFieldState,
    max: Int,
    supporting: String?,
) = QuantityRow(
    label = label,
    icon = icon,
    state = state,
    onLess = form.stepped(state, by = -1, max = max),
    onMore = form.stepped(state, by = 1, max = max),
    supporting = supporting,
)

/** How the series ends: never, on a day its chip then names, or after a number of times. */
@Composable
private fun Ends(
    form: RepeatForm,
    onPickEnd: () -> Unit,
) {
    val ends = form.draft.ends
    val endDate = form.draft.endDate.takeIf { ends == RepeatEndKind.On }
    PanelLabel(stringResource(Res.string.common_repeat_ends))
    ChipGroup {
        ChoiceChip(
            text = stringResource(Res.string.common_repeat_end_kinds_never),
            selected = ends == RepeatEndKind.Never,
            onSelectedChange = { form.update(form.current().copy(ends = RepeatEndKind.Never)) },
            onlyOne = true,
        )
        ChoiceChip(
            text =
                endDate?.let { stringResource(Res.string.common_repeat_panel_ends_on, dateText(it).resolve()) }
                    ?: stringResource(Res.string.common_repeat_end_kinds_on),
            selected = endDate != null,
            onSelectedChange = { onPickEnd() },
            onlyOne = true,
            modifier = Modifier.testTag("repeat-ends-on"),
        )
        ChoiceChip(
            text = stringResource(Res.string.common_repeat_end_kinds_after),
            selected = ends == RepeatEndKind.After,
            onSelectedChange = { form.update(form.current().copy(ends = RepeatEndKind.After)) },
            onlyOne = true,
        )
    }
    if (ends == RepeatEndKind.After) {
        NumberRow(
            form = form,
            label = stringResource(Res.string.common_repeat_panel_times),
            icon = Res.drawable.ic_flag,
            state = form.times,
            max = REPEAT_TIMES_MAX,
            supporting = null,
        )
    }
}
