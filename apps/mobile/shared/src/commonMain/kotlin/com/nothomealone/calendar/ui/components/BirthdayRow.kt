package com.nothomealone.calendar.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.calendar.data.UpcomingBirthday
import com.nothomealone.calendar.view.BirthdayWhen
import com.nothomealone.calendar.view.birthdayWhen
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_birthdays_today
import com.nothomealone.resources.calendar_birthdays_tomorrow
import com.nothomealone.resources.calendar_birthdays_turns
import com.nothomealone.resources.ic_cake
import com.nothomealone.shell.memberColor
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.IconTile
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.ListRowChevron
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
 * A birthday as a list row: the member's avatar for a profile birthday, the cake for a Birthday event, the name,
 * then "Today", "Tomorrow" or the day, and "Turns 12" when the year is known. Tapping it opens it.
 */
@Composable
fun BirthdayRow(
    birthday: UpcomingBirthday,
    today: LocalDate,
    member: Member?,
    onClick: (UpcomingBirthday) -> Unit,
    modifier: Modifier = Modifier,
) {
    val name = birthdayName(birthday)
    val day = nearDay(birthdayWhen(birthday.date, today)) ?: dayHeading(birthday.date)
    val turns = birthday.turns?.let { pluralStringResource(Res.plurals.calendar_birthdays_turns, it, it) }
    ListRow(
        title = name,
        supportingText = listOfNotNull(day, turns).joinToString(" · "),
        leading = {
            when (birthday) {
                is UpcomingBirthday.Profile -> {
                    Avatar(
                        name = member?.displayName ?: name,
                        color = memberColor(member?.colour),
                        size = AvatarSize.Md,
                        photoUrl = member?.avatarUrl,
                    )
                }

                is UpcomingBirthday.Event -> {
                    IconTile(icon = Res.drawable.ic_cake, accent = false)
                }
            }
        },
        trailing = { ListRowChevron() },
        onClick = { onClick(birthday) },
        modifier = modifier.testTag(birthdayTag(birthday)),
    )
}

/** "Today" or "Tomorrow"; null for a later day. */
@Composable
private fun nearDay(whenItIs: BirthdayWhen): String? =
    when (whenItIs) {
        BirthdayWhen.Today -> stringResource(Res.string.calendar_birthdays_today)
        BirthdayWhen.Tomorrow -> stringResource(Res.string.calendar_birthdays_tomorrow)
        is BirthdayWhen.Later -> null
    }
