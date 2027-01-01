package com.nothomealone.notifications

import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.intl.Locale
import com.nothomealone.members.Member
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_moments_yesterday
import com.nothomealone.resources.common_moments_yesterday_at
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_bot
import com.nothomealone.resources.ic_cake
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_cpu
import com.nothomealone.resources.ic_database_backup
import com.nothomealone.resources.ic_files
import com.nothomealone.resources.ic_hard_drive
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_plug
import com.nothomealone.resources.ic_shield
import com.nothomealone.resources.ic_square_check
import com.nothomealone.resources.ic_trophy
import com.nothomealone.resources.ic_webhook
import com.nothomealone.resources.mobile_newer_app_date
import com.nothomealone.resources.mobile_notifications_day_and_month
import com.nothomealone.resources.mobile_notifications_day_and_time
import com.nothomealone.resources.mobile_notifications_mark_read
import com.nothomealone.resources.mobile_notifications_new
import com.nothomealone.resources.mobile_notifications_weekdays_short_friday
import com.nothomealone.resources.mobile_notifications_weekdays_short_monday
import com.nothomealone.resources.mobile_notifications_weekdays_short_saturday
import com.nothomealone.resources.mobile_notifications_weekdays_short_sunday
import com.nothomealone.resources.mobile_notifications_weekdays_short_thursday
import com.nothomealone.resources.mobile_notifications_weekdays_short_tuesday
import com.nothomealone.resources.mobile_notifications_weekdays_short_wednesday
import com.nothomealone.states.clockTime
import com.nothomealone.text.shortMonthName
import com.nothomealone.today.monthName
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.RowEmphasis
import com.nothomealone.ui.components.RowSwipe
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.theme.memberColor
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.TimeZone
import kotlinx.datetime.daysUntil
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.rememberResourceEnvironment
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/**
 * One notification of the list: who of the [members] did it, else its icon, what it says, and when it came
 * ([time]). Tapping opens it, with its text once that is read; swiping an unread one right marks it read.
 */
@Composable
internal fun NotificationRow(
    notification: Notification,
    read: Boolean,
    members: List<Member>,
    time: String,
    onOpen: (NotificationText?) -> Unit,
    onMarkRead: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val text = rememberNotificationText(notification)
    val markRead = stringResource(Res.string.mobile_notifications_mark_read)
    val new = stringResource(Res.string.mobile_notifications_new)
    ScreenRow(
        title = text?.title.orEmpty(),
        // It may start with a connection's name, which would leave no room for what it says.
        titleLines = TITLE_LINES,
        // An empty line while the text is read, so the row keeps its height.
        supporting = if (text == null) "" else text.body,
        supportingLines = TEXT_LINES,
        value = time,
        // On the lead, as the row reads what is in it as one: around the row it would be read apart.
        lead = { Box(modifier = Modifier.semantics { if (!read) stateDescription = new }) { NotificationLead(notification, members) } },
        emphasis = if (read) RowEmphasis.Plain else RowEmphasis.New,
        swipe = if (read) null else RowSwipe(label = markRead, icon = Res.drawable.ic_check, onSwipe = onMarkRead),
        onClick = { onOpen(text) },
        modifier = modifier,
    )
}

@Composable
private fun NotificationLead(
    notification: Notification,
    members: List<Member>,
) {
    val actor = actorOf(notification, members)
    if (actor == null) {
        LeadTile(notificationIcon(notification, members))
    } else {
        Avatar(
            name = actor.displayName,
            color = memberColor(actor.colour),
            photoUrl = actor.avatarUrl,
            // The row's words name them already.
            modifier = Modifier.clearAndSetSemantics {},
        )
    }
}

/**
 * Who [notification] is from. It carries their name only, so they are the one of [members] called that; nobody when
 * it names no one, or when two share the name. What connections may know is about them, not who said so.
 */
internal fun actorOf(
    notification: Notification,
    members: List<Member>,
): Member? {
    if (notification.isWhatConnectionsKnow) return null
    val name = ActorParams.firstNotNullOfOrNull { notification.params[it] as? String } ?: return null
    return members.singleOrNull { it.displayName == name }
}

/** The params that name who a notification is from; one that has two is from the first. */
private val ActorParams = listOf("author", "authorName", GIVER_NAME, "memberName", "parentName", "childName")

/**
 * What [notification] is about, or the plug for a task a connection gave: its giver has the name of nobody in the family.
 * While no [members] are loaded, that can't be told.
 */
internal fun notificationIcon(
    notification: Notification,
    members: List<Member> = emptyList(),
): DrawableResource =
    when (notification.namespace) {
        ModuleKeys.CHAT -> Res.drawable.ic_message_circle
        ModuleKeys.CALENDAR -> if (notification.titleKey == BIRTHDAY_TITLE) Res.drawable.ic_cake else Res.drawable.ic_calendar
        ModuleKeys.TASKS -> if (isGivenByConnection(notification, members)) Res.drawable.ic_plug else Res.drawable.ic_square_check
        ModuleKeys.REWARDS -> Res.drawable.ic_trophy
        ModuleKeys.LOCATION -> if (notification.isWhatConnectionsKnow) Res.drawable.ic_plug else Res.drawable.ic_map_pin
        ModuleKeys.DOCUMENTS -> Res.drawable.ic_files
        else -> platformIconOf(notification.titleKey)
    }

private val Notification.isWhatConnectionsKnow: Boolean
    get() = namespace == ModuleKeys.LOCATION && titleKey in CONNECTIONS_TITLES

private fun isGivenByConnection(
    notification: Notification,
    members: List<Member>,
): Boolean {
    val giver = notification.params[GIVER_NAME] as? String ?: return false
    return members.isNotEmpty() && members.none { it.displayName == giver }
}

private fun platformIconOf(titleKey: String): DrawableResource =
    when (titleKey.substringBefore('.')) {
        "admin-reset" -> Res.drawable.ic_shield
        "free-space-low" -> Res.drawable.ic_hard_drive
        "backup-failed", "backups-work-again" -> Res.drawable.ic_database_backup
        "connection-message", "connections-need-update" -> Res.drawable.ic_plug
        "assistant-connected" -> Res.drawable.ic_bot
        "ai-provider-needs-admin" -> Res.drawable.ic_cpu
        "webhook-switched-off", "webhooks-to-set-up-again" -> Res.drawable.ic_webhook
        else -> Res.drawable.ic_bell
    }

/** The notification's text in the language shown, null for the moment it takes to read the resources. */
@Composable
internal fun rememberNotificationText(notification: Notification): NotificationText? {
    val environment = rememberResourceEnvironment()
    val language = Locale.current.language
    val text by produceState<NotificationText?>(null, notification, environment, language) {
        value = notificationText(notification, environment, language)
    }
    return text
}

/**
 * When something came, as a list shows it: "09:12" today, "Yesterday, 18:05", "Mon 08:00" within the week, then
 * "15 December", with the year when it isn't this one. Without [timeOfDay], as at a row's end, a day before
 * today is named alone and a month is short, so the row's words keep their room: "Yesterday", "Mon", "15 Dec".
 */
@Composable
internal fun recentTime(
    instant: Instant,
    now: Instant,
    timeZone: TimeZone,
    timeOfDay: Boolean = true,
): String {
    val moment = instant.toLocalDateTime(timeZone)
    val today = now.toLocalDateTime(timeZone).date
    val time = clockTime(instant, timeZone)
    val daysAgo = moment.date.daysUntil(today)
    val month = if (timeOfDay) monthName(moment.month) else shortMonthName(moment.month)
    return when {
        daysAgo <= 0 -> {
            time
        }

        daysAgo == 1 -> {
            if (timeOfDay) {
                stringResource(Res.string.common_moments_yesterday_at, time)
            } else {
                stringResource(Res.string.common_moments_yesterday)
            }
        }

        daysAgo < WEEK -> {
            val day = stringResource(shortWeekday(moment.dayOfWeek))
            if (timeOfDay) stringResource(Res.string.mobile_notifications_day_and_time, day, time) else day
        }

        moment.year == today.year -> {
            stringResource(Res.string.mobile_notifications_day_and_month, moment.day.toString(), stringResource(month))
        }

        else -> {
            stringResource(
                Res.string.mobile_newer_app_date,
                moment.day.toString(),
                stringResource(month),
                moment.year.toString(),
            )
        }
    }
}

/** [day] as "Mon"; chat's list shows it too. */
internal fun shortWeekday(day: DayOfWeek): StringResource =
    when (day) {
        DayOfWeek.MONDAY -> Res.string.mobile_notifications_weekdays_short_monday
        DayOfWeek.TUESDAY -> Res.string.mobile_notifications_weekdays_short_tuesday
        DayOfWeek.WEDNESDAY -> Res.string.mobile_notifications_weekdays_short_wednesday
        DayOfWeek.THURSDAY -> Res.string.mobile_notifications_weekdays_short_thursday
        DayOfWeek.FRIDAY -> Res.string.mobile_notifications_weekdays_short_friday
        DayOfWeek.SATURDAY -> Res.string.mobile_notifications_weekdays_short_saturday
        DayOfWeek.SUNDAY -> Res.string.mobile_notifications_weekdays_short_sunday
    }

private const val WEEK = 7
private const val TITLE_LINES = 2
private const val TEXT_LINES = 2
private const val GIVER_NAME = "giverName"

/** What connections learn: "home or away" on notifications sent before family places. */
private val CONNECTIONS_TITLES = setOf("notifications.connections.title", "notifications.homeOrAway.title")
private const val BIRTHDAY_TITLE = "notifications.birthdayReminder.title"
