package com.nothomealone.notifications

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.intl.Locale
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_moments_yesterday_at
import com.nothomealone.resources.mobile_newer_app_date
import com.nothomealone.resources.mobile_notifications_day_and_month
import com.nothomealone.resources.mobile_notifications_day_and_time
import com.nothomealone.resources.mobile_notifications_mark_read
import com.nothomealone.resources.mobile_notifications_weekdays_short_friday
import com.nothomealone.resources.mobile_notifications_weekdays_short_monday
import com.nothomealone.resources.mobile_notifications_weekdays_short_saturday
import com.nothomealone.resources.mobile_notifications_weekdays_short_sunday
import com.nothomealone.resources.mobile_notifications_weekdays_short_thursday
import com.nothomealone.resources.mobile_notifications_weekdays_short_tuesday
import com.nothomealone.resources.mobile_notifications_weekdays_short_wednesday
import com.nothomealone.resources.notifications_page_unread
import com.nothomealone.states.clockTime
import com.nothomealone.today.monthName
import com.nothomealone.ui.components.Dot
import com.nothomealone.ui.components.ListRowChevron
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import kotlinx.coroutines.launch
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.TimeZone
import kotlinx.datetime.daysUntil
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.rememberResourceEnvironment
import org.jetbrains.compose.resources.stringResource
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlin.time.Instant

/**
 * One notification of the list (design 3.2): unread ones tinted, with a dot and the title in bold. Tapping
 * opens it; swiping it to either side, or TalkBack's "Mark as read", marks an unread one read.
 */
@Composable
internal fun NotificationRow(
    notification: Notification,
    read: Boolean,
    now: Instant,
    timeZone: TimeZone,
    onOpen: () -> Unit,
    onMarkRead: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val markReadLabel = stringResource(Res.string.mobile_notifications_mark_read)
    val actions = if (read) emptyList() else listOf(CustomAccessibilityAction(markReadLabel) { onMarkRead().let { true } })
    SwipeToMarkRead(enabled = !read, onMarkRead = onMarkRead, modifier = modifier.semantics { customActions = actions }) {
        NotificationRowButton(read = read, onClick = onOpen) {
            NotificationRowContent(notification, read, recentTime(notification.createdAt, now, timeZone))
        }
    }
}

@Composable
private fun NotificationRowButton(
    read: Boolean,
    onClick: () -> Unit,
    content: @Composable () -> Unit,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val unread = stringResource(Res.string.notifications_page_unread)
    val background =
        when {
            pressed -> colors.accentPressed
            read -> colors.background
            else -> colors.rowSelected
        }
    UnstyledButton(
        onClick = onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        contentAlignment = Alignment.CenterStart,
        contentPadding = PaddingValues(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space3),
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space14)
                .semantics { if (!read) stateDescription = unread }
                .nhaFocusRing(interactionSource, RectangleShape)
                .background(background),
    ) {
        content()
    }
}

@Composable
private fun NotificationRowContent(
    notification: Notification,
    read: Boolean,
    time: String,
) {
    val colors = NhaTheme.colors
    val typography = NhaTheme.typography
    val text = rememberNotificationText(notification)
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3), modifier = Modifier.fillMaxWidth()) {
        Box(modifier = Modifier.width(NhaSpacing.space2).padding(top = NhaSpacing.space2), contentAlignment = Alignment.Center) {
            if (!read) Dot()
        }
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5)) {
            Text(
                text = text?.title.orEmpty(),
                style = if (read) typography.body else typography.body.copy(fontWeight = FontWeight.SemiBold),
                color = colors.foreground,
            )
            text?.body?.let { Text(text = it, style = typography.bodySm, color = colors.mutedForeground) }
            Text(text = time, style = typography.bodySm, color = colors.subtleForeground)
        }
        if (notification.link != null) ListRowChevron(modifier = Modifier.align(Alignment.CenterVertically))
    }
}

/** The notification's text in the language shown, null for the moment it takes to read the resources. */
@Composable
private fun rememberNotificationText(notification: Notification): NotificationText? {
    val environment = rememberResourceEnvironment()
    val language = Locale.current.language
    val text by produceState<NotificationText?>(null, notification, environment, language) {
        value = notificationText(notification, environment, language)
    }
    return text
}

/** Drags the row sideways; let go past a third of its width, it marks the notification read and slides back. */
@Composable
private fun SwipeToMarkRead(
    enabled: Boolean,
    onMarkRead: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    val offset = remember { Animatable(0f) }
    val scope = rememberCoroutineScope()
    val threshold = with(LocalDensity.current) { SWIPE_THRESHOLD.toPx() }
    Box(
        modifier =
            modifier
                .fillMaxWidth()
                .draggable(
                    state = rememberDraggableState { delta -> scope.launch { offset.snapTo(offset.value + delta) } },
                    orientation = Orientation.Horizontal,
                    enabled = enabled,
                    onDragStopped = {
                        if (abs(offset.value) >= threshold) onMarkRead()
                        offset.animateTo(0f)
                    },
                ).offset { IntOffset(offset.value.roundToInt(), 0) },
    ) {
        content()
    }
}

/**
 * When a notification came, as the list shows it: "09:12" today, "Yesterday, 18:05", "Mon 08:00" within the
 * week, then "15 December", with the year when it isn't this one.
 */
@Composable
internal fun recentTime(
    instant: Instant,
    now: Instant,
    timeZone: TimeZone,
): String {
    val moment = instant.toLocalDateTime(timeZone)
    val today = now.toLocalDateTime(timeZone).date
    val time = clockTime(instant, timeZone)
    val daysAgo = moment.date.daysUntil(today)
    return when {
        daysAgo <= 0 -> {
            time
        }

        daysAgo == 1 -> {
            stringResource(Res.string.common_moments_yesterday_at, time)
        }

        daysAgo < WEEK -> {
            stringResource(Res.string.mobile_notifications_day_and_time, stringResource(shortWeekday(moment.dayOfWeek)), time)
        }

        moment.year == today.year -> {
            stringResource(Res.string.mobile_notifications_day_and_month, moment.day.toString(), stringResource(monthName(moment.month)))
        }

        else -> {
            stringResource(
                Res.string.mobile_newer_app_date,
                moment.day.toString(),
                stringResource(monthName(moment.month)),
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
private val SWIPE_THRESHOLD = 96.dp
