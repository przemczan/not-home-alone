package com.nothomealone.repeat

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.foundation.text.input.then
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.composeunstyled.Text
import com.nothomealone.notifications.shortWeekday
import com.nothomealone.platform.rememberDateTimePicker
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_repeat_day_of_month
import com.nothomealone.resources.common_repeat_day_of_month_hint
import com.nothomealone.resources.common_repeat_day_of_month_on_start
import com.nothomealone.resources.common_repeat_doesnt_repeat
import com.nothomealone.resources.common_repeat_done
import com.nothomealone.resources.common_repeat_end_date
import com.nothomealone.resources.common_repeat_end_kinds_after
import com.nothomealone.resources.common_repeat_end_kinds_never
import com.nothomealone.resources.common_repeat_end_kinds_on
import com.nothomealone.resources.common_repeat_end_times
import com.nothomealone.resources.common_repeat_ends
import com.nothomealone.resources.common_repeat_fewer
import com.nothomealone.resources.common_repeat_interval
import com.nothomealone.resources.common_repeat_interval_units_day
import com.nothomealone.resources.common_repeat_interval_units_month
import com.nothomealone.resources.common_repeat_interval_units_week
import com.nothomealone.resources.common_repeat_interval_units_year
import com.nothomealone.resources.common_repeat_label
import com.nothomealone.resources.common_repeat_more
import com.nothomealone.resources.common_repeat_units_day
import com.nothomealone.resources.common_repeat_units_month
import com.nothomealone.resources.common_repeat_units_week
import com.nothomealone.resources.common_repeat_units_year
import com.nothomealone.resources.common_repeat_weekdays
import com.nothomealone.resources.ic_minus
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_repeat
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Chip
import com.nothomealone.ui.components.DateField
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.FieldControl
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.components.RadioGroup
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.PluralStringResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/**
 * Design 9.8: how a task or an event repeats, with the fields of the web's repeat-fields.tsx. The unit, the
 * interval with Fewer and More, the weekdays of a weekly repeat or the day of a monthly one, and how the
 * series ends, "On a date" opening the date picker; the rule reads back in words at the bottom.
 *
 * It edits [repeat], null for one that doesn't repeat, which opens on weeks from [firstDate]'s weekday (a
 * task's due date, an event's start); a monthly repeat starts on its day, and the last day can't be before
 * it. "Done" answers the rule through [onRepeatChange] and "Doesn't repeat" answers null, each only when it
 * changed, and closes; Back, the close button and a swipe close it unchanged. [onFirstDate] keeps the rule on
 * the first date, as an event's is: its weekday stays chosen and the day of the month is its own.
 */
@Composable
fun RepeatSheet(
    state: BottomSheetState,
    repeat: Repeat?,
    firstDate: LocalDate,
    onRepeatChange: (Repeat?) -> Unit,
    onFirstDate: Boolean = false,
) {
    val scope = rememberCoroutineScope()

    fun closeThen(chosen: Repeat?) {
        if (chosen != repeat) onRepeatChange(chosen)
        scope.launch { state.hide() }
    }
    // The footer and the fields share the form; each opening starts from the saved rule.
    var form by remember(repeat, firstDate) { mutableStateOf(RepeatForm(repeat, firstDate)) }
    BottomSheet(
        state = state,
        onDismiss = { form = RepeatForm(repeat, firstDate) },
        title = stringResource(Res.string.common_repeat_label),
        footer = {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
                Button(
                    text = stringResource(Res.string.common_repeat_doesnt_repeat),
                    onClick = { closeThen(null) },
                    variant = ButtonVariant.Ghost,
                    modifier = Modifier.weight(1f),
                )
                Button(
                    text = stringResource(Res.string.common_repeat_done),
                    onClick = { closeThen(form.current().toRepeat()) },
                    modifier = Modifier.weight(1f),
                )
            }
        },
    ) {
        RepeatFields(form = form, firstDate = firstDate, onFirstDate = onFirstDate)
    }
}

/**
 * The draft as the sheet edits it: the typed numbers in their inputs' states, the rest in [draft]. A unit
 * that doesn't repeat yet starts on weeks, as the design does.
 */
@Stable
private class RepeatForm(
    repeat: Repeat?,
    firstDate: LocalDate,
) {
    var draft by mutableStateOf(repeatDraftOf(repeat).let { if (it.unit == null) it.withUnit(RepeatUnit.Week, firstDate) else it })
        private set
    val interval = TextFieldState(draft.interval)
    val dayOfMonth = TextFieldState(draft.dayOfMonth)
    val times = TextFieldState(draft.times)

    fun current(): RepeatDraft =
        draft.copy(interval = interval.text.toString(), dayOfMonth = dayOfMonth.text.toString(), times = times.text.toString())

    fun update(next: RepeatDraft) {
        draft = next
        if (next.interval != interval.text.toString()) interval.setTextAndPlaceCursorAtEnd(next.interval)
        if (next.dayOfMonth != dayOfMonth.text.toString()) dayOfMonth.setTextAndPlaceCursorAtEnd(next.dayOfMonth)
        if (next.times != times.text.toString()) times.setTextAndPlaceCursorAtEnd(next.times)
    }
}

@Composable
private fun RepeatFields(
    form: RepeatForm,
    firstDate: LocalDate,
    onFirstDate: Boolean,
) {
    val unit = form.draft.unit ?: RepeatUnit.Week
    val unitNames = RepeatUnit.entries.associateWith { stringResource(unitName(it)) }
    Column(
        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
    ) {
        SegmentedControl(
            options = RepeatUnit.entries,
            selected = unit,
            onSelectedChange = { form.update(form.current().withUnit(it, firstDate)) },
            optionLabel = { unitNames.getValue(it) },
        )
        IntervalField(form = form, unit = unit)
        when (unit) {
            RepeatUnit.Week -> WeekdayChips(form = form, kept = firstDate.dayOfWeek.takeIf { onFirstDate })
            RepeatUnit.Month -> DayOfMonthField(form = form, onFirstDate = onFirstDate)
            else -> Unit
        }
        EndsField(form = form, firstDate = firstDate)
        form.current().toRepeat()?.let { rule ->
            Alert(text = repeatSummaryText(rule), icon = Res.drawable.ic_repeat, modifier = Modifier.fillMaxWidth())
        }
    }
}

/** Every how many units: Fewer, the number, More, and the unit's word for it. */
@Composable
private fun IntervalField(
    form: RepeatForm,
    unit: RepeatUnit,
) {
    val count = whole(form.interval.text.toString(), REPEAT_INTERVAL_MAX)

    fun step(by: Int) {
        form.update(form.current().copy(interval = (count + by).coerceIn(1, REPEAT_INTERVAL_MAX).toString()))
    }
    Field(label = stringResource(Res.string.common_repeat_interval)) { control ->
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(
                icon = Res.drawable.ic_minus,
                contentDescription = stringResource(Res.string.common_repeat_fewer),
                onClick = { step(-1) },
                enabled = count > 1,
            )
            NumberInput(state = form.interval, maxLength = REPEAT_INTERVAL_MAX.toString().length, field = control)
            IconButton(
                icon = Res.drawable.ic_plus,
                contentDescription = stringResource(Res.string.common_repeat_more),
                onClick = { step(1) },
                enabled = count < REPEAT_INTERVAL_MAX,
            )
            Text(
                text = pluralStringResource(intervalUnitName(unit), count),
                style = NhaTheme.typography.body,
                color = NhaTheme.colors.foreground,
                modifier = Modifier.weight(1f).padding(start = NhaSpacing.space2),
            )
        }
    }
}

/** The weekdays a weekly repeat falls on, Monday first, as seven chips sharing the row; [kept] stays chosen. */
@Composable
private fun WeekdayChips(
    form: RepeatForm,
    kept: DayOfWeek?,
) {
    Field(label = stringResource(Res.string.common_repeat_weekdays)) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5)) {
            DayOfWeek.entries.forEach { weekday ->
                Chip(
                    text = stringResource(shortWeekday(weekday)),
                    selected = weekday in form.draft.weekdays,
                    onSelectedChange = { form.update(form.current().toggleWeekday(weekday, kept)) },
                    compact = true,
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}

/** A monthly repeat's day, typed, or shown as the first date's when the repeat stays on it. */
@Composable
private fun DayOfMonthField(
    form: RepeatForm,
    onFirstDate: Boolean,
) {
    Field(
        label = stringResource(Res.string.common_repeat_day_of_month),
        hint =
            stringResource(
                if (onFirstDate) Res.string.common_repeat_day_of_month_on_start else Res.string.common_repeat_day_of_month_hint,
            ),
    ) { control ->
        NumberInput(state = form.dayOfMonth, maxLength = DAY_OF_MONTH_MAX.toString().length, field = control, readOnly = onFirstDate)
    }
}

/** How the series ends; "On a date" opens the date picker at once, and the last day stays below to change. */
@Composable
private fun EndsField(
    form: RepeatForm,
    firstDate: LocalDate,
) {
    val picker = rememberDateTimePicker()
    val label = stringResource(Res.string.common_repeat_ends)
    val kindNames = RepeatEndKind.entries.associateWith { stringResource(endKindName(it)) }

    fun pickEndDate(onPicked: (LocalDate) -> Unit) = picker.pickDate(form.draft.endDate ?: firstDate, firstDate, onPicked)
    Field(label = label) {
        RadioGroup(
            value = form.draft.ends,
            onValueChange = { kind ->
                form.update(form.current().copy(ends = kind, endDate = form.draft.endDate ?: firstDate.takeIf { kind == RepeatEndKind.On }))
                if (kind == RepeatEndKind.On) pickEndDate { form.update(form.current().copy(endDate = it)) }
            },
            options = RepeatEndKind.entries,
            optionLabel = { kindNames.getValue(it) },
            contentDescription = label,
        )
    }
    val endDate = form.draft.endDate
    if (form.draft.ends == RepeatEndKind.On && endDate != null) {
        DateField(
            label = stringResource(Res.string.common_repeat_end_date),
            date = endDate,
            onDateChange = { form.update(form.current().copy(endDate = it)) },
            minDate = firstDate,
        )
    }
    if (form.draft.ends == RepeatEndKind.After) {
        Field(label = stringResource(Res.string.common_repeat_end_times)) { control ->
            NumberInput(state = form.times, maxLength = REPEAT_TIMES_MAX.toString().length, field = control)
        }
    }
}

/** A number's input, as wide as the design's: digits only, at most [maxLength] of them. */
@Composable
private fun NumberInput(
    state: TextFieldState,
    maxLength: Int,
    field: FieldControl,
    readOnly: Boolean = false,
) {
    Input(
        state = state,
        field = field,
        readOnly = readOnly,
        inputTransformation = remember(maxLength) { digitsOnly.then(InputTransformation.maxLength(maxLength)) },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        modifier = Modifier.width(NUMBER_WIDTH),
    )
}

private val digitsOnly = InputTransformation { if (!asCharSequence().all(Char::isDigit)) revertAllChanges() }

/** The design's `.tasks-num`: a number's input, 72 dp wide. */
private val NUMBER_WIDTH = 72.dp

private fun unitName(unit: RepeatUnit): StringResource =
    when (unit) {
        RepeatUnit.Day -> Res.string.common_repeat_units_day
        RepeatUnit.Week -> Res.string.common_repeat_units_week
        RepeatUnit.Month -> Res.string.common_repeat_units_month
        RepeatUnit.Year -> Res.string.common_repeat_units_year
    }

private fun intervalUnitName(unit: RepeatUnit): PluralStringResource =
    when (unit) {
        RepeatUnit.Day -> Res.plurals.common_repeat_interval_units_day
        RepeatUnit.Week -> Res.plurals.common_repeat_interval_units_week
        RepeatUnit.Month -> Res.plurals.common_repeat_interval_units_month
        RepeatUnit.Year -> Res.plurals.common_repeat_interval_units_year
    }

private fun endKindName(kind: RepeatEndKind): StringResource =
    when (kind) {
        RepeatEndKind.Never -> Res.string.common_repeat_end_kinds_never
        RepeatEndKind.On -> Res.string.common_repeat_end_kinds_on
        RepeatEndKind.After -> Res.string.common_repeat_end_kinds_after
    }
