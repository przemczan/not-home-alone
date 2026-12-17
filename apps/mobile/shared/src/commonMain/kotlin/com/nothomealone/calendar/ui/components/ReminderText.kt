package com.nothomealone.calendar.ui.components

import androidx.compose.runtime.Composable
import com.nothomealone.calendar.data.MyEventReminders
import com.nothomealone.calendar.data.ReminderChoice
import com.nothomealone.calendar.data.ReminderSource
import com.nothomealone.calendar.view.ReminderAmount
import com.nothomealone.calendar.view.daysAmount
import com.nothomealone.calendar.view.minutesAmount
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_reminders_at_start
import com.nothomealone.resources.calendar_reminders_at_start_inline
import com.nothomealone.resources.calendar_reminders_day_at
import com.nothomealone.resources.calendar_reminders_days
import com.nothomealone.resources.calendar_reminders_hours
import com.nothomealone.resources.calendar_reminders_mine_birthday
import com.nothomealone.resources.calendar_reminders_mine_default
import com.nothomealone.resources.calendar_reminders_mine_none
import com.nothomealone.resources.calendar_reminders_mine_off
import com.nothomealone.resources.calendar_reminders_mine_own
import com.nothomealone.resources.calendar_reminders_minutes
import com.nothomealone.resources.calendar_reminders_none
import com.nothomealone.resources.calendar_reminders_none_inline
import com.nothomealone.resources.calendar_reminders_on_the_day
import com.nothomealone.resources.calendar_reminders_on_the_day_inline
import com.nothomealone.resources.calendar_reminders_weeks
import com.nothomealone.ui.components.clockText
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/*
 * Reminders in words, as the web's reminder-texts.ts and my-reminders.tsx put them: "1 hour before", "On the
 * day", and as a sentence goes on, "on the day at 08:00".
 */

/** [amount] in words; [inline] is the lower-case form a sentence goes on with. */
@Composable
fun reminderAmountText(
    amount: ReminderAmount,
    inline: Boolean = false,
): String =
    when (amount) {
        ReminderAmount.AtStart -> {
            stringResource(if (inline) Res.string.calendar_reminders_at_start_inline else Res.string.calendar_reminders_at_start)
        }

        ReminderAmount.OnTheDay -> {
            stringResource(if (inline) Res.string.calendar_reminders_on_the_day_inline else Res.string.calendar_reminders_on_the_day)
        }

        is ReminderAmount.Minutes -> {
            pluralStringResource(Res.plurals.calendar_reminders_minutes, amount.count, amount.count)
        }

        is ReminderAmount.Hours -> {
            pluralStringResource(Res.plurals.calendar_reminders_hours, amount.count, amount.count)
        }

        is ReminderAmount.Days -> {
            pluralStringResource(Res.plurals.calendar_reminders_days, amount.count, amount.count)
        }

        is ReminderAmount.Weeks -> {
            pluralStringResource(Res.plurals.calendar_reminders_weeks, amount.count, amount.count)
        }
    }

/** One reminder as a chip or a choice shows it: "1 hour before", "On the day" (its time shown apart). */
@Composable
fun reminderChoiceLabel(choice: ReminderChoice): String =
    when (choice) {
        is ReminderChoice.Timed -> reminderAmountText(minutesAmount(choice.minutesBefore))
        is ReminderChoice.Day -> reminderAmountText(daysAmount(choice.daysBefore))
    }

/** One reminder as a sentence goes on with it: "1 hour before", "on the day at 08:00". */
@Composable
fun reminderChoiceText(choice: ReminderChoice): String =
    when (choice) {
        is ReminderChoice.Timed -> {
            reminderAmountText(minutesAmount(choice.minutesBefore), inline = true)
        }

        is ReminderChoice.Day -> {
            stringResource(
                Res.string.calendar_reminders_day_at,
                reminderAmountText(daysAmount(choice.daysBefore), inline = true),
                clockText(choice.time),
            )
        }
    }

/** A default reminder on a row of its own (design 5.2): "1 hour before", "On the day at 08:00", "None". */
@Composable
fun reminderSettingText(choice: ReminderChoice?): String =
    when (choice) {
        null -> stringResource(Res.string.calendar_reminders_none)
        is ReminderChoice.Timed -> reminderChoiceLabel(choice)
        is ReminderChoice.Day -> stringResource(Res.string.calendar_reminders_day_at, reminderChoiceLabel(choice), clockText(choice.time))
    }

/** Reminders as a sentence goes on with them, by commas; "none" for none. */
@Composable
fun reminderChoicesText(choices: List<ReminderChoice>): String =
    if (choices.isEmpty()) {
        stringResource(Res.string.calendar_reminders_none_inline)
    } else {
        choices.map { reminderChoiceText(it) }.joinToString(", ")
    }

/** What the member gets on an occurrence (design 10.6): "Default: 1 hour before", "Off", "None". */
@Composable
fun myRemindersSummary(reminders: MyEventReminders): String =
    when (reminders.source) {
        ReminderSource.Own -> {
            if (reminders.effective.isEmpty()) {
                stringResource(Res.string.calendar_reminders_mine_off)
            } else {
                stringResource(Res.string.calendar_reminders_mine_own, reminderChoicesText(reminders.effective))
            }
        }

        ReminderSource.Default -> {
            stringResource(Res.string.calendar_reminders_mine_default, reminderChoicesText(reminders.effective))
        }

        ReminderSource.Birthday -> {
            stringResource(Res.string.calendar_reminders_mine_birthday, reminderChoicesText(reminders.effective))
        }

        ReminderSource.None -> {
            stringResource(Res.string.calendar_reminders_mine_none)
        }
    }
