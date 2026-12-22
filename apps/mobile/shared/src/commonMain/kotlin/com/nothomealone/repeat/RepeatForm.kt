package com.nothomealone.repeat

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_repeat_end_kinds_after
import com.nothomealone.resources.common_repeat_end_kinds_never
import com.nothomealone.resources.common_repeat_end_kinds_on
import com.nothomealone.resources.common_repeat_interval_units_day
import com.nothomealone.resources.common_repeat_interval_units_month
import com.nothomealone.resources.common_repeat_interval_units_week
import com.nothomealone.resources.common_repeat_interval_units_year
import com.nothomealone.resources.common_repeat_units_day
import com.nothomealone.resources.common_repeat_units_month
import com.nothomealone.resources.common_repeat_units_week
import com.nothomealone.resources.common_repeat_units_year
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.PluralStringResource
import org.jetbrains.compose.resources.StringResource

/**
 * The draft as the sheet and the panel edit it: the typed numbers in their inputs' states, the rest in [draft]. A unit
 * that doesn't repeat yet starts on weeks, as the design does.
 */
@Stable
internal class RepeatForm(
    repeat: Repeat?,
    firstDate: LocalDate,
) {
    var draft by mutableStateOf(repeatDraftOf(repeat).let { if (it.unit == null) it.withUnit(RepeatUnit.Week, firstDate) else it })
        private set
    val interval = TextFieldState(draft.interval)
    val dayOfMonth = TextFieldState(draft.dayOfMonth)
    val times = TextFieldState(draft.times)

    /** The number typed in [field], up to [max], one more or less; null when there is no further to go. */
    fun stepped(
        field: TextFieldState,
        by: Int,
        max: Int,
    ): (() -> Unit)? {
        val next = whole(field.text.toString(), max) + by
        return if (next in 1..max) ({ field.setTextAndPlaceCursorAtEnd(next.toString()) }) else null
    }

    fun current(): RepeatDraft =
        draft.copy(interval = interval.text.toString(), dayOfMonth = dayOfMonth.text.toString(), times = times.text.toString())

    fun update(next: RepeatDraft) {
        draft = next
        if (next.interval != interval.text.toString()) interval.setTextAndPlaceCursorAtEnd(next.interval)
        if (next.dayOfMonth != dayOfMonth.text.toString()) dayOfMonth.setTextAndPlaceCursorAtEnd(next.dayOfMonth)
        if (next.times != times.text.toString()) times.setTextAndPlaceCursorAtEnd(next.times)
    }
}

internal fun unitName(unit: RepeatUnit): StringResource =
    when (unit) {
        RepeatUnit.Day -> Res.string.common_repeat_units_day
        RepeatUnit.Week -> Res.string.common_repeat_units_week
        RepeatUnit.Month -> Res.string.common_repeat_units_month
        RepeatUnit.Year -> Res.string.common_repeat_units_year
    }

internal fun intervalUnitName(unit: RepeatUnit): PluralStringResource =
    when (unit) {
        RepeatUnit.Day -> Res.plurals.common_repeat_interval_units_day
        RepeatUnit.Week -> Res.plurals.common_repeat_interval_units_week
        RepeatUnit.Month -> Res.plurals.common_repeat_interval_units_month
        RepeatUnit.Year -> Res.plurals.common_repeat_interval_units_year
    }

internal fun endKindName(kind: RepeatEndKind): StringResource =
    when (kind) {
        RepeatEndKind.Never -> Res.string.common_repeat_end_kinds_never
        RepeatEndKind.On -> Res.string.common_repeat_end_kinds_on
        RepeatEndKind.After -> Res.string.common_repeat_end_kinds_after
    }
