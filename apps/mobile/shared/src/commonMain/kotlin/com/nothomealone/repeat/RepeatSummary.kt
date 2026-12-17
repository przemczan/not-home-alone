package com.nothomealone.repeat

import androidx.compose.runtime.Composable
import com.nothomealone.notifications.shortWeekday
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_repeat_every_day
import com.nothomealone.resources.common_repeat_every_month
import com.nothomealone.resources.common_repeat_every_week
import com.nothomealone.resources.common_repeat_every_year
import com.nothomealone.resources.common_repeat_times
import com.nothomealone.resources.common_repeat_until
import com.nothomealone.text.ResourceText
import com.nothomealone.text.dateText
import com.nothomealone.text.resolve

/**
 * How a task or an event repeats, in words, as the web's repeat-summary.ts says it from the same
 * translations: "Every 2 weeks on Mon, Thu until 31 Dec 2026". Read it with [ResourceText.resolve], or
 * in composition with [repeatSummaryText].
 */
fun repeatSummary(repeat: Repeat): ResourceText = withEnd(ruleText(repeat), repeat.ends)

/** [repeatSummary] in the language the app shows. */
@Composable
fun repeatSummaryText(repeat: Repeat): String = repeatSummary(repeat).resolve()

private fun ruleText(repeat: Repeat): ResourceText {
    val count = repeat.interval
    val number = ResourceText.Plain(count.toString())
    return when (repeat) {
        is Repeat.Daily -> {
            ResourceText.Plural(Res.plurals.common_repeat_every_day, count, listOf(number))
        }

        is Repeat.Weekly -> {
            ResourceText.Plural(Res.plurals.common_repeat_every_week, count, listOf(number, weekdaysText(repeat)))
        }

        is Repeat.Monthly -> {
            ResourceText.Plural(
                Res.plurals.common_repeat_every_month,
                count,
                listOf(number, ResourceText.Plain(repeat.dayOfMonth.toString())),
            )
        }

        is Repeat.Yearly -> {
            ResourceText.Plural(Res.plurals.common_repeat_every_year, count, listOf(number))
        }
    }
}

/** The weekdays' short names, Monday first, as the web's short unit list: "Mon, Thu". */
private fun weekdaysText(repeat: Repeat.Weekly): ResourceText =
    ResourceText.Joined(repeat.weekdays.sorted().map { ResourceText.Single(shortWeekday(it)) }, separator = ", ")

private fun withEnd(
    rule: ResourceText,
    ends: RepeatEnd,
): ResourceText =
    when (ends) {
        RepeatEnd.Never -> {
            rule
        }

        is RepeatEnd.On -> {
            ResourceText.Single(Res.string.common_repeat_until, listOf(rule, dateText(ends.date)))
        }

        is RepeatEnd.After -> {
            ResourceText.Plural(Res.plurals.common_repeat_times, ends.times, listOf(rule, ResourceText.Plain(ends.times.toString())))
        }
    }
