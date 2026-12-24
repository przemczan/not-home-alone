package com.nothomealone.calendar.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.calendar.data.UpcomingBirthday
import com.nothomealone.calendar.view.BirthdayWhen
import com.nothomealone.calendar.view.birthdayWhen
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_birthdays_screen_in_days
import com.nothomealone.resources.calendar_birthdays_today
import com.nothomealone.resources.calendar_birthdays_tomorrow
import com.nothomealone.resources.calendar_birthdays_turns
import com.nothomealone.resources.calendar_today_mobile_birthday_in_days
import com.nothomealone.resources.calendar_today_mobile_birthday_tomorrow
import com.nothomealone.resources.ic_cake
import com.nothomealone.text.shortDayAndMonth
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.theme.memberColor
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** Whose birthday it is: a member's display name, or a Birthday event's title. */
fun birthdayName(birthday: UpcomingBirthday): String =
    when (birthday) {
        is UpcomingBirthday.Profile -> birthday.displayName
        is UpcomingBirthday.Event -> birthday.title
    }

/** The row's test tag, by where the birthday comes from and its day. */
fun birthdayTag(birthday: UpcomingBirthday): String =
    when (birthday) {
        is UpcomingBirthday.Profile -> "birthday-member-${birthday.memberId}-${birthday.date}"
        is UpcomingBirthday.Event -> "birthday-event-${birthday.eventId}-${birthday.date}"
    }

/**
 * A birthday as a row: the member's avatar for a profile birthday, the cake for a Birthday event, the name, "Turns 12"
 * when the year is known with its day, and how far off it is. Tapping it opens it.
 */
@Composable
internal fun BirthdayRow(
    birthday: UpcomingBirthday,
    today: LocalDate,
    member: Member?,
    onClick: (UpcomingBirthday) -> Unit,
    modifier: Modifier = Modifier,
) {
    val turns = birthday.turns?.let { pluralStringResource(Res.plurals.calendar_birthdays_turns, it, it) }
    ScreenRow(
        title = birthdayName(birthday),
        supporting = listOfNotNull(turns, shortDayAndMonth(birthday.date, today)).joinToString(" · "),
        value = farOff(birthdayWhen(birthday.date, today)),
        lead = {
            when (birthday) {
                is UpcomingBirthday.Profile -> {
                    Avatar(
                        name = member?.displayName ?: birthday.displayName,
                        color = memberColor(member?.colour),
                        size = AvatarSize.Md,
                        photoUrl = member?.avatarUrl,
                    )
                }

                is UpcomingBirthday.Event -> {
                    LeadTile(Res.drawable.ic_cake)
                }
            }
        },
        onClick = { onClick(birthday) },
        modifier = modifier.testTag(birthdayTag(birthday)),
    )
}

@Composable
private fun farOff(whenItIs: BirthdayWhen): String =
    when (whenItIs) {
        BirthdayWhen.Today -> stringResource(Res.string.calendar_birthdays_today)
        BirthdayWhen.Tomorrow -> stringResource(Res.string.calendar_birthdays_tomorrow)
        is BirthdayWhen.Later -> pluralStringResource(Res.plurals.calendar_birthdays_screen_in_days, whenItIs.inDays, whenItIs.inDays)
    }

/** "Ola in 4 days"; null on the day itself. */
@Composable
fun birthdayAhead(
    birthday: UpcomingBirthday,
    today: LocalDate,
): String? {
    val name = birthdayName(birthday)
    return when (val whenItIs = birthdayWhen(birthday.date, today)) {
        BirthdayWhen.Today -> {
            null
        }

        BirthdayWhen.Tomorrow -> {
            stringResource(Res.string.calendar_today_mobile_birthday_tomorrow, name)
        }

        is BirthdayWhen.Later -> {
            pluralStringResource(Res.plurals.calendar_today_mobile_birthday_in_days, whenItIs.inDays, name, whenItIs.inDays)
        }
    }
}
