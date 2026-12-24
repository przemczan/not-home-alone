package com.nothomealone.chat.ui.poll

import androidx.compose.runtime.Composable
import com.nothomealone.chat.data.PollChoice
import com.nothomealone.text.shortDayAndMonth
import com.nothomealone.ui.components.clockText
import kotlinx.datetime.LocalDate

/** An option as it reads: its words, "Sat 26 Dec" or "Sat 26 Dec, 18:00", with the year when it isn't [today]'s. */
@Composable
internal fun pollChoiceText(
    choice: PollChoice,
    today: LocalDate,
): String =
    when (choice) {
        is PollChoice.Words -> choice.text
        is PollChoice.Day -> shortDayAndMonth(choice.date, today)
        is PollChoice.DayAndTime -> "${shortDayAndMonth(choice.clock.date, today)}, ${clockText(choice.clock.time)}"
    }
