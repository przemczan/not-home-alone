package com.nothomealone.calendar.ui.feed

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.calendar.data.CalendarFeedLink
import com.nothomealone.calendar.ui.CalendarMessage
import com.nothomealone.calendar.ui.components.FoundSetting
import com.nothomealone.calendar.ui.components.SettingsDock
import com.nothomealone.calendar.ui.components.loadedStatus
import com.nothomealone.calendar.view.wallClockIn
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_feed_only_taking_part
import com.nothomealone.resources.calendar_feed_only_taking_part_hint
import com.nothomealone.resources.calendar_feed_renew_confirm_title
import com.nothomealone.resources.calendar_feed_renew_title
import com.nothomealone.resources.calendar_feed_screen_intro_off
import com.nothomealone.resources.calendar_feed_screen_intro_on
import com.nothomealone.resources.calendar_feed_screen_last_read
import com.nothomealone.resources.calendar_feed_screen_make
import com.nothomealone.resources.calendar_feed_screen_making
import com.nothomealone.resources.calendar_feed_screen_never_read
import com.nothomealone.resources.calendar_feed_screen_private
import com.nothomealone.resources.calendar_feed_screen_private_hint
import com.nothomealone.resources.calendar_feed_screen_renew_hint
import com.nothomealone.resources.calendar_feed_screen_renew_text
import com.nothomealone.resources.calendar_feed_screen_turn_off
import com.nothomealone.resources.calendar_feed_screen_turn_off_hint
import com.nothomealone.resources.calendar_feed_screen_turn_off_text
import com.nothomealone.resources.calendar_feed_screen_turn_off_title
import com.nothomealone.resources.calendar_feed_screen_turned_off
import com.nothomealone.resources.calendar_feed_screen_turned_on
import com.nothomealone.resources.calendar_feed_screen_turning_off
import com.nothomealone.resources.calendar_feed_title
import com.nothomealone.resources.calendar_reminders_screen_getting
import com.nothomealone.resources.calendar_reminders_screen_load_failed
import com.nothomealone.resources.calendar_screens_load_failed_text
import com.nothomealone.resources.calendar_screens_off
import com.nothomealone.resources.calendar_screens_on
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.ic_link
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_power
import com.nothomealone.resources.ic_smartphone
import com.nothomealone.resources.ic_user
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.text.shortDayAndMonth
import com.nothomealone.ui.components.DetailRow
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LoadingRows
import com.nothomealone.ui.components.OptionSwitchRow
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.ScreenText
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.StatusDot
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.clockText
import com.nothomealone.ui.components.questionPanel
import com.nothomealone.ui.components.rememberSnackbarHostState
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * The phone calendar link, pushed from the calendar's options: [CalendarFeedContent] wired to [viewModel], its
 * notices shown as snackbars.
 */
@Composable
fun CalendarFeedScreen(
    navigator: ShellNavigator,
    viewModel: CalendarFeedViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    LaunchedEffect(viewModel) {
        viewModel.notices.collect { notice ->
            launch { snackbar.show(getString(noticeText(notice))) }
        }
    }
    CalendarFeedContent(
        uiState = uiState,
        snackbar = snackbar,
        actions =
            CalendarFeedActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onOnlyTakingPartChange = viewModel::onOnlyTakingPartChange,
                onMake = viewModel::onMake,
                onRenew = viewModel::onRenew,
                onTurnOff = viewModel::onTurnOff,
                onConfirmed = viewModel::onConfirmed,
                onConfirmDismissed = viewModel::onConfirmDismissed,
                onAddToCalendar = viewModel::onAddToCalendar,
                onLinkSaved = viewModel::onLinkSaved,
            ),
    )
}

private fun noticeText(notice: CalendarFeedNotice) =
    when (notice) {
        CalendarFeedNotice.TurnedOn -> {
            Res.string.calendar_feed_screen_turned_on
        }

        CalendarFeedNotice.TurnedOff -> {
            Res.string.calendar_feed_screen_turned_off
        }

        is CalendarFeedNotice.WriteFailed -> {
            if (notice.cause is ApiProblemException) Res.string.common_errors_generic else Res.string.common_server_unreachable
        }
    }

/** What the screen's controls do: [CalendarFeedScreen] wires them to the ViewModel; tests pass those they follow. */
internal class CalendarFeedActions(
    val onBack: () -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onOnlyTakingPartChange: (Boolean) -> Unit = {},
    val onMake: () -> Unit = {},
    val onRenew: () -> Unit = {},
    val onTurnOff: () -> Unit = {},
    val onConfirmed: () -> Unit = {},
    val onConfirmDismissed: () -> Unit = {},
    val onAddToCalendar: () -> Unit = {},
    /** "I've saved the link", the only way its panel closes. */
    val onLinkSaved: () -> Unit = {},
)

/**
 * The phone calendar link as drawn from [uiState]: on, with when a calendar last read it, or off, never its address,
 * and "Only events I take part in". Off, the wide button makes a link; on, it can be made anew or turned off, each asked
 * first. A link just made opens [feedLinkPanel], the only place its address shows. Times are in [timeZone].
 */
@Composable
internal fun CalendarFeedContent(
    uiState: CalendarFeedUiState,
    actions: CalendarFeedActions,
    snackbar: SnackbarHostState,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
    now: Instant = Clock.System.now(),
) {
    val loaded = uiState.link as? LoadState.Content
    ScreenLayout(
        title = stringResource(Res.string.calendar_feed_title),
        status = feedStatus(uiState, timeZone, now),
        onBack = actions.onBack,
        dock = { dock ->
            SettingsDock(
                state = dock,
                snackbar = snackbar,
                settings = if (loaded?.data == null) emptyList() else foundSettings(uiState, actions),
                panel = feedPanel(uiState, actions),
                row =
                    when {
                        uiState.link is LoadState.Error -> ({ TryAgainRow(actions.onRefresh) })
                        loaded != null && loaded.data == null -> ({ MakeRow(uiState.busy, actions.onMake) })
                        else -> null
                    },
            )
        },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) {
            when (val link = uiState.link) {
                LoadState.Loading -> {
                    LoadingRows()
                }

                is LoadState.Error -> {
                    CalendarMessage(
                        icon = Res.drawable.ic_smartphone,
                        title = stringResource(Res.string.calendar_reminders_screen_load_failed),
                        text = stringResource(Res.string.calendar_screens_load_failed_text),
                        padding = padding,
                    )
                }

                is LoadState.Content -> {
                    FeedSettings(link.data, uiState, actions, padding)
                }
            }
        }
    }
}

@Composable
private fun feedStatus(
    uiState: CalendarFeedUiState,
    timeZone: TimeZone,
    now: Instant,
): ScreenStatus =
    when (uiState.busy) {
        FeedBusy.Making -> {
            ScreenStatus(stringResource(Res.string.calendar_feed_screen_making))
        }

        FeedBusy.TurningOff -> {
            ScreenStatus(stringResource(Res.string.calendar_feed_screen_turning_off))
        }

        FeedBusy.Setting, null -> {
            loadedStatus(uiState.link, uiState.offline, timeZone, Res.string.calendar_reminders_screen_getting) { link ->
                val readAt = link?.lastFetchedAt?.let { wallClockIn(it, timeZone) }
                when {
                    link == null -> {
                        ScreenStatus(stringResource(Res.string.calendar_screens_off))
                    }

                    readAt == null -> {
                        ScreenStatus(stringResource(Res.string.calendar_feed_screen_never_read), StatusDot.Live)
                    }

                    else -> {
                        val day = shortDayAndMonth(readAt.date, wallClockIn(now, timeZone).date)
                        ScreenStatus(
                            stringResource(Res.string.calendar_feed_screen_last_read, day, clockText(readAt.time)),
                            StatusDot.Live,
                        )
                    }
                }
            }
        }
    }

@Composable
private fun MakeRow(
    busy: FeedBusy?,
    onMake: () -> Unit,
) {
    DockButtonRow(
        text = stringResource(Res.string.calendar_feed_screen_make),
        icon = Res.drawable.ic_link,
        onClick = onMake,
        busy = busy != null,
        modifier = Modifier.testTag("feed-make"),
    )
}

@Composable
private fun FeedSettings(
    link: CalendarFeedLink?,
    uiState: CalendarFeedUiState,
    actions: CalendarFeedActions,
    padding: PaddingValues,
) {
    val free = uiState.busy == null
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
        val intro = if (link == null) Res.string.calendar_feed_screen_intro_off else Res.string.calendar_feed_screen_intro_on
        ScreenText(stringResource(intro))
        OptionSwitchRow(
            text = stringResource(Res.string.calendar_feed_only_taking_part),
            icon = Res.drawable.ic_user,
            checked = uiState.onlyTakingPart,
            onCheckedChange = actions.onOnlyTakingPartChange,
            supporting = stringResource(Res.string.calendar_feed_only_taking_part_hint),
            enabled = free,
            modifier = Modifier.testTag("feed-only-taking-part"),
        )
        if (link == null) {
            DetailRow(
                text = stringResource(Res.string.calendar_feed_screen_private),
                icon = Res.drawable.ic_lock,
                supporting = stringResource(Res.string.calendar_feed_screen_private_hint),
            )
        } else {
            DetailRow(
                text = stringResource(Res.string.calendar_feed_renew_title),
                icon = Res.drawable.ic_link,
                supporting = stringResource(Res.string.calendar_feed_screen_renew_hint),
                onClick = actions.onRenew,
                modifier = Modifier.testTag("feed-renew"),
            )
            DetailRow(
                text = stringResource(Res.string.calendar_feed_screen_turn_off),
                icon = Res.drawable.ic_power,
                supporting = stringResource(Res.string.calendar_feed_screen_turn_off_hint),
                onClick = actions.onTurnOff,
                modifier = Modifier.testTag("feed-turn-off"),
            )
        }
    }
}

@Composable
private fun foundSettings(
    uiState: CalendarFeedUiState,
    actions: CalendarFeedActions,
): List<FoundSetting> =
    listOf(
        FoundSetting(
            text = stringResource(Res.string.calendar_feed_only_taking_part),
            icon = Res.drawable.ic_user,
            value = stringResource(if (uiState.onlyTakingPart) Res.string.calendar_screens_on else Res.string.calendar_screens_off),
            onOpen = { actions.onOnlyTakingPartChange(!uiState.onlyTakingPart) },
        ),
        FoundSetting(stringResource(Res.string.calendar_feed_renew_title), Res.drawable.ic_link, onOpen = actions.onRenew),
        FoundSetting(stringResource(Res.string.calendar_feed_screen_turn_off), Res.drawable.ic_power, onOpen = actions.onTurnOff),
    )

/** The link just made, or the question asked before one ends. */
@Composable
private fun feedPanel(
    uiState: CalendarFeedUiState,
    actions: CalendarFeedActions,
): DockPanel? {
    uiState.made?.let { return feedLinkPanel(it.url, uiState.noCalendarApp, actions.onAddToCalendar, actions.onLinkSaved) }
    return when (uiState.confirming) {
        FeedConfirm.Renew -> {
            questionPanel(
                key = "feed-renew",
                title = stringResource(Res.string.calendar_feed_renew_confirm_title),
                text = stringResource(Res.string.calendar_feed_screen_renew_text),
                act = stringResource(Res.string.calendar_feed_renew_title),
                onAct = actions.onConfirmed,
                onClose = actions.onConfirmDismissed,
                destructive = false,
            )
        }

        FeedConfirm.TurnOff -> {
            questionPanel(
                key = "feed-turn-off",
                title = stringResource(Res.string.calendar_feed_screen_turn_off_title),
                text = stringResource(Res.string.calendar_feed_screen_turn_off_text),
                act = stringResource(Res.string.calendar_feed_screen_turn_off),
                onAct = actions.onConfirmed,
                onClose = actions.onConfirmDismissed,
            )
        }

        null -> {
            null
        }
    }
}
