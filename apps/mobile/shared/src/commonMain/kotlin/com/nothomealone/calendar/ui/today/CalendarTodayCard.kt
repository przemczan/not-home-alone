package com.nothomealone.calendar.ui.today

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.calendar.CalendarModuleEntry
import com.nothomealone.calendar.ui.CalendarLoadFailed
import com.nothomealone.calendar.ui.components.EventRow
import com.nothomealone.calendar.ui.components.tappable
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.calendar.view.ViewTarget
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.TodayCard
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_today_none
import com.nothomealone.resources.calendar_today_title
import com.nothomealone.resources.ic_chevron_right
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.CardHeader
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/**
 * The calendar's card on Today (design 3.1): today's events in the phone's zone, each opening its sheet, and the
 * header opening the calendar. It always shows, "Nothing on today" when the day is free, as the web's card does,
 * so Today keeps the way to the calendar.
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
            onRetry = viewModel::refresh,
        )
    }
}

@Composable
internal fun CalendarTodayCardContent(
    uiState: CalendarTodayUiState,
    onOpenCalendar: () -> Unit,
    onOpenEvent: (ViewEvent) -> Unit,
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
        when (val events = uiState.events) {
            is LoadState.Content -> {
                if (today != null && events.data.isNotEmpty()) {
                    TodayEvents(events.data, today, uiState.members, onOpenEvent)
                } else {
                    NothingOnToday()
                }
            }

            is LoadState.Error -> {
                CalendarLoadFailed(
                    onRetry = onRetry,
                    modifier = Modifier.padding(start = NhaSpacing.space3, end = NhaSpacing.space3, bottom = NhaSpacing.space3),
                )
            }

            LoadState.Loading -> {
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
