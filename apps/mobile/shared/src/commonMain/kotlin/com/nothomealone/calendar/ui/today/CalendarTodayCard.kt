package com.nothomealone.calendar.ui.today

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.calendar.CalendarModuleEntry
import com.nothomealone.calendar.UpcomingBirthdaysRoute
import com.nothomealone.calendar.data.UpcomingBirthday
import com.nothomealone.calendar.ui.CalendarLoadFailed
import com.nothomealone.calendar.ui.components.BirthdayRow
import com.nothomealone.calendar.ui.components.BirthdayRowStyle
import com.nothomealone.calendar.ui.components.EventRow
import com.nothomealone.calendar.ui.components.tappable
import com.nothomealone.calendar.ui.openMemberProfile
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.calendar.view.ViewTarget
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.TodayCard
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_today_birthdays
import com.nothomealone.resources.calendar_today_none
import com.nothomealone.resources.calendar_today_show_all
import com.nothomealone.resources.calendar_today_title
import com.nothomealone.resources.ic_chevron_right
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.CardHeader
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.ListRowChevron
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/**
 * The calendar's card on Today (design 3.1): today's events in the phone's zone, each opening its sheet, and the
 * header opening the calendar; then, while the week from today has any, its nearest birthdays, each opening its
 * member's profile or its event, and "Show all birthdays", which opens Upcoming birthdays. It always shows,
 * "Nothing on today" when the day is free, as the web's card does, so Today keeps the way to the calendar.
 */
object CalendarTodayCard : TodayCard {
    @Composable
    override fun Content(navigator: ShellNavigator) {
        val viewModel: CalendarTodayViewModel = koinViewModel()
        val uiState by viewModel.uiState.collectAsStateWithLifecycle()
        CalendarTodayCardContent(
            uiState = uiState,
            onOpenCalendar = { navigator.openModule(ModuleKeys.CALENDAR) },
            onOpenEvent = { event ->
                when (val target = event.target) {
                    is ViewTarget.Event -> navigator.openLink(CalendarModuleEntry.linkTo(target))
                    is ViewTarget.Profile -> navigator.openModule(ModuleKeys.CALENDAR)
                }
            },
            onOpenBirthday = { birthday ->
                when (birthday) {
                    is UpcomingBirthday.Profile -> {
                        openMemberProfile(navigator, birthday.memberId, uiState.memberId)
                    }

                    is UpcomingBirthday.Event -> {
                        navigator.openLink(CalendarModuleEntry.linkTo(ViewTarget.Event(birthday.eventId, birthday.occurrence)))
                    }
                }
            },
            onShowAllBirthdays = { navigator.push(UpcomingBirthdaysRoute) },
            onRetry = viewModel::refresh,
        )
    }
}

@Composable
internal fun CalendarTodayCardContent(
    uiState: CalendarTodayUiState,
    onOpenCalendar: () -> Unit,
    onOpenEvent: (ViewEvent) -> Unit,
    onOpenBirthday: (UpcomingBirthday) -> Unit,
    onShowAllBirthdays: () -> Unit,
    onRetry: suspend () -> Unit,
    modifier: Modifier = Modifier,
) {
    Card(modifier = modifier.fillMaxWidth().testTag("today-card-calendar")) {
        CardHeader(
            title = stringResource(Res.string.calendar_today_title),
            modifier = Modifier.tappable(onOpenCalendar),
            action = {
                Icon(
                    icon = Res.drawable.ic_chevron_right,
                    contentDescription = null,
                    size = NhaSpacing.space5,
                    tint = NhaTheme.colors.subtleForeground,
                )
            },
        )
        val today = uiState.today
        val events = uiState.events
        val birthdays = uiState.birthdays
        when {
            events is LoadState.Error || birthdays is LoadState.Error -> {
                CalendarLoadFailed(
                    onRetry = onRetry,
                    modifier = Modifier.padding(start = NhaSpacing.space3, end = NhaSpacing.space3, bottom = NhaSpacing.space3),
                )
            }

            // Both at once, as the web's card, so the birthdays don't push the card down a moment later.
            events is LoadState.Content && birthdays is LoadState.Content -> {
                if (today != null && events.data.isNotEmpty()) {
                    TodayEvents(events.data, today, uiState.members, onOpenEvent)
                } else {
                    NothingOnToday()
                }
                if (today != null && birthdays.data.isNotEmpty()) {
                    TodayBirthdays(birthdays.data, today, uiState.members, onOpenBirthday, onShowAllBirthdays)
                }
            }

            else -> {
                Skeleton(
                    modifier =
                        Modifier
                            .fillMaxWidth()
                            .padding(start = NhaSpacing.space3, end = NhaSpacing.space3, bottom = NhaSpacing.space3)
                            .height(NhaSpacing.space12),
                )
            }
        }
    }
}

@Composable
private fun TodayEvents(
    events: List<ViewEvent>,
    today: LocalDate,
    members: Map<String, Member>,
    onOpenEvent: (ViewEvent) -> Unit,
) {
    Column(
        modifier =
            Modifier.padding(
                start = NhaSpacing.space3,
                end = NhaSpacing.space3,
                top = NhaSpacing.space1Point5,
                bottom = NhaSpacing.space3,
            ),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        events.forEach { event -> EventRow(event = event, day = today, members = members, onClick = onOpenEvent) }
    }
}

/** The week's nearest birthdays under their heading, each with how near it is, then "Show all birthdays". */
@Composable
private fun TodayBirthdays(
    birthdays: List<UpcomingBirthday>,
    today: LocalDate,
    members: Map<String, Member>,
    onOpenBirthday: (UpcomingBirthday) -> Unit,
    onShowAll: () -> Unit,
) {
    Column(modifier = Modifier.padding(bottom = NhaSpacing.space2).testTag("today-calendar-birthdays")) {
        Text(
            text = stringResource(Res.string.calendar_today_birthdays),
            style = NhaTheme.typography.label,
            color = NhaTheme.colors.mutedForeground,
            modifier =
                Modifier
                    .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space1)
                    .semantics { heading() },
        )
        birthdays.forEach { birthday ->
            BirthdayRow(
                birthday = birthday,
                today = today,
                member = (birthday as? UpcomingBirthday.Profile)?.let { members[it.memberId] },
                style = BirthdayRowStyle.Countdown,
                onClick = onOpenBirthday,
            )
        }
        Row(
            modifier =
                Modifier
                    .fillMaxWidth()
                    .tappable(onShowAll)
                    .padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space3)
                    .testTag("today-calendar-birthdays-all"),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = stringResource(Res.string.calendar_today_show_all),
                style = NhaTheme.typography.label,
                color = NhaTheme.colors.link,
                modifier = Modifier.weight(1f),
            )
            ListRowChevron()
        }
    }
}

@Composable
private fun NothingOnToday() {
    Text(
        text = stringResource(Res.string.calendar_today_none),
        style = NhaTheme.typography.bodySm,
        color = NhaTheme.colors.mutedForeground,
        modifier =
            Modifier.padding(
                start = NhaSpacing.space4,
                end = NhaSpacing.space4,
                top = NhaSpacing.space1,
                bottom = NhaSpacing.space3,
            ),
    )
}
