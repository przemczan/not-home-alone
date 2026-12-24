package com.nothomealone.ui.catalogue

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_catalogue_design_open_month
import com.nothomealone.text.dayHeading
import com.nothomealone.ui.components.DateGrid
import com.nothomealone.ui.components.DateGridDay
import com.nothomealone.ui.components.DateGridDot
import com.nothomealone.ui.components.DateGridHandle
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.LocalDate
import kotlinx.datetime.plus
import org.jetbrains.compose.resources.stringResource

/** The catalogue's today, a Monday, so its pictures stay the same. */
internal val SampleToday = LocalDate(year = 2026, month = 12, day = 21)

/** Two weeks that end in the next month, with a day picked, days with one to many members on, and one that can't be picked. */
@Composable
internal fun DateGridSamples() {
    val members = NhaTheme.colors.members
    val dots =
        listOf(
            DateGridDot(members.teal.color),
            DateGridDot(members.violet.color),
            DateGridDot(members.green.color, hollow = true),
            DateGridDot(members.blue.color, hollow = true),
        )
    var picked by remember { mutableStateOf(SampleToday.plus(5, DateTimeUnit.DAY)) }
    val days =
        List(14) { index ->
            val date = SampleToday.plus(index, DateTimeUnit.DAY)
            DateGridDay(
                date = date,
                label = dayHeading(date),
                dots = dots.take(index),
                outside = date.month != SampleToday.month,
                enabled = index != 13,
            )
        }
    PageSample {
        DateGrid(days = days.take(7), today = SampleToday, picked = SampleToday, onPick = {})
        DateGrid(days = days, today = SampleToday, picked = picked, onPick = { picked = it })
        DateGridHandle(label = stringResource(Res.string.mobile_catalogue_design_open_month), opens = true, onPull = {})
    }
}
