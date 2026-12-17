package com.nothomealone.calendar.ui.feed

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.calendar.data.CalendarFeedLink
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_feed_active
import com.nothomealone.resources.calendar_feed_address
import com.nothomealone.resources.calendar_feed_cancel
import com.nothomealone.resources.calendar_feed_intro
import com.nothomealone.resources.calendar_feed_load_failed
import com.nothomealone.resources.calendar_feed_made_fetched
import com.nothomealone.resources.calendar_feed_made_never
import com.nothomealone.resources.calendar_feed_make
import com.nothomealone.resources.calendar_feed_mobile_no_link
import com.nothomealone.resources.calendar_feed_mobile_not_active
import com.nothomealone.resources.calendar_feed_only_taking_part
import com.nothomealone.resources.calendar_feed_only_taking_part_hint
import com.nothomealone.resources.calendar_feed_renew_confirm
import com.nothomealone.resources.calendar_feed_renew_confirm_body
import com.nothomealone.resources.calendar_feed_renew_confirm_title
import com.nothomealone.resources.calendar_feed_renew_description
import com.nothomealone.resources.calendar_feed_renew_title
import com.nothomealone.resources.calendar_feed_title
import com.nothomealone.resources.calendar_feed_turn_off_confirm
import com.nothomealone.resources.calendar_feed_turn_off_confirm_body
import com.nothomealone.resources.calendar_feed_turn_off_confirm_title
import com.nothomealone.resources.calendar_feed_turn_off_description
import com.nothomealone.resources.calendar_feed_turn_off_done
import com.nothomealone.resources.calendar_feed_turn_off_title
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.ic_circle_off
import com.nothomealone.resources.ic_link
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.settings.RowDivider
import com.nothomealone.settings.SettingsCard
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.states.ScreenState
import com.nothomealone.states.clockTime
import com.nothomealone.text.dateText
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.BadgeTone
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.IconTile
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.components.SpinnerSize
import com.nothomealone.ui.components.Switch
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import kotlin.time.Instant

/**
 * The phone calendar link, pushed from the calendar's overflow: [CalendarFeedContent] wired to [viewModel], its
 * notices shown as snackbars, and the sheet of a link just made over it.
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
                onMadeLinkDone = viewModel::onMadeLinkDone,
            ),
    )
}

private fun noticeText(notice: CalendarFeedNotice) =
    when (notice) {
        CalendarFeedNotice.TurnedOff -> {
            Res.string.calendar_feed_turn_off_done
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
    /** Done on the made link's sheet, once it is off screen. */
    val onMadeLinkDone: () -> Unit = {},
)

/**
 * The phone calendar link as drawn from [uiState]: what the feed is, then the link's state, "Active" with when it
 * was made and last fetched, or "Not active", never its address, and "Only events I take part in". With no link,
 * "Make link"; with one, "Make a new link" and "Turn off feed", each asked first. A link just made opens
 * [MadeFeedLinkSheet], the only place its address shows. Times are in [timeZone].
 */
@Composable
internal fun CalendarFeedContent(
    uiState: CalendarFeedUiState,
    actions: CalendarFeedActions,
    snackbar: SnackbarHostState,
    modifier: Modifier = Modifier,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
) {
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title = stringResource(Res.string.calendar_feed_title),
            navigation = { TopBarBackButton(onClick = actions.onBack) },
            modifier = Modifier.fillMaxWidth(),
        )
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            ScreenState(
                state = uiState.link,
                errorTitle = stringResource(Res.string.calendar_feed_load_failed),
                onRetry = actions.onRefresh,
                skeleton = { FeedSkeleton() },
                timeZone = timeZone,
            ) { link ->
                RefreshableLists(onRefresh = actions.onRefresh) {
                    FeedSettings(link = link, uiState = uiState, actions = actions, timeZone = timeZone)
                }
            }
            SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
    }
    Dialog(
        visible = uiState.confirming == FeedConfirm.Renew,
        title = stringResource(Res.string.calendar_feed_renew_confirm_title),
        text = stringResource(Res.string.calendar_feed_renew_confirm_body),
        confirm = DialogAction(stringResource(Res.string.calendar_feed_renew_confirm), actions.onConfirmed),
        dismiss = DialogAction(stringResource(Res.string.calendar_feed_cancel), actions.onConfirmDismissed),
    )
    Dialog(
        visible = uiState.confirming == FeedConfirm.TurnOff,
        title = stringResource(Res.string.calendar_feed_turn_off_confirm_title),
        text = stringResource(Res.string.calendar_feed_turn_off_confirm_body),
        confirm = DialogAction(stringResource(Res.string.calendar_feed_turn_off_confirm), actions.onConfirmed),
        dismiss = DialogAction(stringResource(Res.string.calendar_feed_cancel), actions.onConfirmDismissed),
        destructive = true,
    )
    MadeFeedLinkSheet(
        made = uiState.made,
        noCalendarApp = uiState.noCalendarApp,
        onAddToCalendar = actions.onAddToCalendar,
        onDone = actions.onMadeLinkDone,
    )
}

@Composable
private fun FeedSettings(
    link: CalendarFeedLink?,
    uiState: CalendarFeedUiState,
    actions: CalendarFeedActions,
    timeZone: TimeZone,
) {
    val colors = NhaTheme.colors
    val busy = uiState.busy
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(NhaSpacing.space4),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
    ) {
        Text(
            text = stringResource(Res.string.calendar_feed_intro),
            style = NhaTheme.typography.bodySm,
            color = colors.mutedForeground,
        )
        SettingsCard {
            ListRow(
                title = stringResource(Res.string.calendar_feed_address),
                supportingText =
                    if (link == null) stringResource(Res.string.calendar_feed_mobile_no_link) else linkMade(link, timeZone),
                leading = { IconTile(icon = Res.drawable.ic_link, accent = link != null) },
                trailing = {
                    if (link == null) {
                        Badge(text = stringResource(Res.string.calendar_feed_mobile_not_active))
                    } else {
                        Badge(text = stringResource(Res.string.calendar_feed_active), tone = BadgeTone.Success)
                    }
                },
                modifier = Modifier.testTag("feed-status"),
            )
            RowDivider()
            val onlyTakingPart = stringResource(Res.string.calendar_feed_only_taking_part)
            ListRow(
                title = onlyTakingPart,
                supportingText = stringResource(Res.string.calendar_feed_only_taking_part_hint),
                trailing = {
                    Switch(
                        checked = link?.onlyTakingPart ?: uiState.draftOnlyTakingPart,
                        onCheckedChange = actions.onOnlyTakingPartChange,
                        label = onlyTakingPart,
                        enabled = busy == null,
                        showLabel = false,
                    )
                },
                modifier = Modifier.testTag("feed-only-taking-part"),
            )
        }
        if (link == null) {
            Button(
                text = stringResource(Res.string.calendar_feed_make),
                onClick = actions.onMake,
                leadingIcon = Res.drawable.ic_link,
                loading = busy == FeedBusy.Making,
                enabled = busy == null,
                modifier = Modifier.fillMaxWidth().testTag("feed-make"),
            )
        } else {
            SettingsCard {
                FeedActionRow(
                    title = stringResource(Res.string.calendar_feed_renew_title),
                    text = stringResource(Res.string.calendar_feed_renew_description),
                    icon = Res.drawable.ic_refresh_cw,
                    working = busy == FeedBusy.Making,
                    onClick = actions.onRenew.takeIf { busy == null },
                    tag = "feed-renew",
                )
                RowDivider()
                FeedActionRow(
                    title = stringResource(Res.string.calendar_feed_turn_off_title),
                    text = stringResource(Res.string.calendar_feed_turn_off_description),
                    icon = Res.drawable.ic_circle_off,
                    working = busy == FeedBusy.TurningOff,
                    onClick = actions.onTurnOff.takeIf { busy == null },
                    tag = "feed-turn-off",
                )
            }
        }
    }
}

/** A row that asks before it writes: its icon, what it does and why, and a spinner while it [working]. */
@Composable
private fun FeedActionRow(
    title: String,
    text: String,
    icon: DrawableResource,
    working: Boolean,
    onClick: (() -> Unit)?,
    tag: String,
) {
    ListRow(
        title = title,
        supportingText = text,
        leading = { Icon(icon = icon, contentDescription = null) },
        trailing = if (working) ({ Spinner(size = SpinnerSize.Small) }) else null,
        onClick = onClick,
        modifier = Modifier.testTag(tag),
    )
}

/** "Made on 21 Dec 2026, 12:00, never fetched." or with when a calendar last fetched it. */
@Composable
private fun linkMade(
    link: CalendarFeedLink,
    timeZone: TimeZone,
): String {
    val createdAt = moment(link.createdAt, timeZone)
    val lastFetchedAt = link.lastFetchedAt ?: return stringResource(Res.string.calendar_feed_made_never, createdAt)
    return stringResource(Res.string.calendar_feed_made_fetched, createdAt, moment(lastFetchedAt, timeZone))
}

/** [instant] as the web's moment: "21 Dec 2026, 12:00". */
@Composable
private fun moment(
    instant: Instant,
    timeZone: TimeZone,
): String = "${dateText(instant.toLocalDateTime(timeZone).date).resolve()}, ${clockTime(instant, timeZone)}"

@Composable
private fun FeedSkeleton() {
    SkeletonGroup {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) {
            Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space4))
            Skeleton(modifier = Modifier.fillMaxWidth(INTRO_END_WIDTH).height(NhaSpacing.space4))
            Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space24))
        }
    }
}

private const val INTRO_END_WIDTH = 0.6f
