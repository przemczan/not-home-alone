package com.nothomealone.tasks.rewards.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_circle_check
import com.nothomealone.resources.ic_coins
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_rotate_ccw
import com.nothomealone.resources.ic_shopping_cart
import com.nothomealone.resources.ic_undo_2
import com.nothomealone.resources.rewards_mobile_history
import com.nothomealone.resources.rewards_name
import com.nothomealone.resources.rewards_points_adjust
import com.nothomealone.resources.rewards_points_amount
import com.nothomealone.resources.rewards_points_by_at
import com.nothomealone.resources.rewards_points_empty_history
import com.nothomealone.resources.rewards_points_empty_history_title
import com.nothomealone.resources.rewards_points_entry_line
import com.nothomealone.resources.rewards_points_load_failed
import com.nothomealone.resources.rewards_states_retry
import com.nothomealone.settings.RowDivider
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.states.NotAvailableScreen
import com.nothomealone.states.ScreenState
import com.nothomealone.states.SwitchedOffScreen
import com.nothomealone.tasks.rewards.PointsHistoryRoute
import com.nothomealone.tasks.rewards.data.PointsEntry
import com.nothomealone.tasks.rewards.data.PointsEntryKind
import com.nothomealone.tasks.rewards.data.PointsHistory
import com.nothomealone.tasks.ui.LoadMore
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.IconTile
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filter
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf
import kotlin.math.absoluteValue

/** A member's points history, as [route] names it: [PointsHistoryContent] wired to [viewModel]. */
@Composable
fun PointsHistoryScreen(
    route: PointsHistoryRoute,
    navigator: ShellNavigator,
    viewModel: PointsHistoryViewModel = koinViewModel { parametersOf(route) },
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    RewardsNotices(notices = viewModel.notices, snackbar = snackbar)
    PointsHistoryContent(
        uiState = uiState,
        snackbar = snackbar,
        actions =
            PointsHistoryActions(
                onBack = navigator::back,
                onGoToToday = { navigator.openLink("/") },
                onRefresh = viewModel::refresh,
                onLoadMore = viewModel::loadMore,
                onAdjust = viewModel::adjust,
            ),
    )
}

/** What the points history's controls do: the screen wires them to the view model; tests pass those they follow. */
internal class PointsHistoryActions(
    val onBack: () -> Unit = {},
    val onGoToToday: () -> Unit = {},
    val onRefresh: suspend () -> Unit = {},
    /** The next page, as the list nears its end. */
    val onLoadMore: () -> Unit = {},
    /** A Parent's change by hand: the signed amount and the reason. */
    val onAdjust: (amount: Int, reason: String) -> Unit = { _, _ -> },
)

/**
 * A member's points history, newest first, as drawn from [uiState]: each change with what it was for (the task, the
 * reward or the reason), what made it and when, and the points it added or took away. Older entries load as the
 * list nears its end. A Parent sees anyone's, the member named under the title, and adds or takes away points from
 * the top bar; a Child opening another member's gets design 11.14.
 */
@Composable
internal fun PointsHistoryContent(
    uiState: PointsHistoryUiState,
    snackbar: SnackbarHostState,
    actions: PointsHistoryActions,
    modifier: Modifier = Modifier,
) {
    val title = stringResource(Res.string.rewards_mobile_history)
    when {
        uiState.switchedOff -> {
            SwitchedOffScreen(
                module = stringResource(Res.string.rewards_name),
                onGoToToday = actions.onGoToToday,
                onBack = actions.onBack,
                modifier = modifier,
            )
            return
        }

        uiState.notAvailable -> {
            NotAvailableScreen(title = title, onBack = actions.onBack, modifier = modifier)
            return
        }
    }
    var adjusting by remember { mutableStateOf(false) }
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title = title,
            subtitle = uiState.memberName,
            navigation = { TopBarBackButton(onClick = actions.onBack) },
            actions = { AdjustAction(mayAdjust = uiState.mayAdjust, onClick = { adjusting = true }) },
            modifier = Modifier.fillMaxWidth(),
        )
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            ScreenState(
                state = uiState.history,
                errorTitle = stringResource(Res.string.rewards_points_load_failed),
                onRetry = actions.onRefresh,
                skeleton = { RewardsSkeleton() },
                isEmpty = { it.entries.isEmpty() },
                empty = { RefreshableLists(onRefresh = actions.onRefresh) { HistoryEmpty() } },
                timeZone = uiState.zone,
            ) { history ->
                RefreshableLists(onRefresh = actions.onRefresh) { HistoryList(history, uiState, actions) }
            }
            SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
    }
    if (adjusting) {
        AdjustPointsSheet(memberName = uiState.memberName.orEmpty(), onAdjust = actions.onAdjust, onDismiss = { adjusting = false })
    }
}

/** A Parent's "Add or take away points". */
@Composable
private fun RowScope.AdjustAction(
    mayAdjust: Boolean,
    onClick: () -> Unit,
) {
    if (mayAdjust) {
        IconButton(
            icon = Res.drawable.ic_plus,
            contentDescription = stringResource(Res.string.rewards_points_adjust),
            onClick = onClick,
            modifier = Modifier.testTag("rewards-adjust"),
        )
    }
}

@Composable
private fun HistoryList(
    history: PointsHistory,
    uiState: PointsHistoryUiState,
    actions: PointsHistoryActions,
) {
    val listState = rememberLazyListState()
    LoadMoreAtEnd(listState = listState, hasMore = history.hasMore && uiState.loadMore == LoadMore.Idle, onLoadMore = actions.onLoadMore)
    LazyColumn(
        state = listState,
        modifier = Modifier.fillMaxSize().background(NhaTheme.colors.card).testTag("rewards-history-list"),
        contentPadding = PaddingValues(bottom = NhaSpacing.space18),
    ) {
        itemsIndexed(history.entries, key = { _, entry -> entry.id }) { index, entry ->
            if (index > 0) RowDivider()
            HistoryEntry(entry = entry, by = uiState.nameOf(entry.byMemberId), zone = uiState.zone)
        }
        item(key = "load-more") { LoadMoreFooter(uiState.loadMore, history.hasMore, actions.onLoadMore) }
    }
}

/**
 * One change: the task, reward or reason it was for, what made it, who made it when, and the points with their
 * sign, green when added. A change with nothing to name is titled by its kind.
 */
@Composable
private fun HistoryEntry(
    entry: PointsEntry,
    by: String?,
    zone: TimeZone,
) {
    val kind = stringResource(pointsKindText(entry.kind))
    val what = entry.taskTitle ?: entry.rewardName ?: entry.reason
    val date = dayText(entry.createdAt, zone)
    val whenText = if (by == null) date else stringResource(Res.string.rewards_points_by_at, by, date)
    val added = entry.amount > 0
    ListRow(
        title = what ?: kind,
        supportingText = if (what == null) whenText else stringResource(Res.string.rewards_points_entry_line, kind, whenText),
        leading = { IconTile(icon = kindIcon(entry.kind), accent = entry.kind == PointsEntryKind.TaskApproved) },
        trailing = {
            Text(
                text = pluralStringResource(Res.plurals.rewards_points_amount, entry.amount.absoluteValue, signedPoints(entry.amount)),
                style = NhaTheme.typography.label,
                color = if (added) NhaTheme.colors.successForeground else NhaTheme.colors.destructiveText,
            )
        },
        modifier = Modifier.testTag("points-entry-${entry.id}"),
    )
}

private fun kindIcon(kind: PointsEntryKind): DrawableResource =
    when (kind) {
        PointsEntryKind.TaskApproved -> Res.drawable.ic_circle_check
        PointsEntryKind.ApprovalUndone -> Res.drawable.ic_undo_2
        PointsEntryKind.ByHand -> Res.drawable.ic_pencil
        PointsEntryKind.RewardBought -> Res.drawable.ic_shopping_cart
        PointsEntryKind.RewardRefunded -> Res.drawable.ic_rotate_ccw
    }

@Composable
private fun HistoryEmpty() {
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        EmptyState(
            icon = Res.drawable.ic_coins,
            title = stringResource(Res.string.rewards_points_empty_history_title),
            text = stringResource(Res.string.rewards_points_empty_history),
            modifier = Modifier.fillMaxWidth().testTag("rewards-history-empty"),
        )
    }
}

/** Calls [onLoadMore] once the list's last rows come into view while [hasMore]. */
@Composable
private fun LoadMoreAtEnd(
    listState: LazyListState,
    hasMore: Boolean,
    onLoadMore: () -> Unit,
) {
    val currentOnLoadMore by rememberUpdatedState(onLoadMore)
    LaunchedEffect(listState, hasMore) {
        if (!hasMore) return@LaunchedEffect
        snapshotFlow {
            val layout = listState.layoutInfo
            val last = layout.visibleItemsInfo.lastOrNull()?.index ?: 0
            layout.totalItemsCount > 0 && last >= layout.totalItemsCount - LOAD_MORE_AHEAD
        }.distinctUntilChanged()
            .filter { it }
            .collect { currentOnLoadMore() }
    }
}

/** The list's foot: a spinner while older entries load, or why they didn't with "Try again". */
@Composable
private fun LoadMoreFooter(
    loadMore: LoadMore,
    hasMore: Boolean,
    onLoadMore: () -> Unit,
) {
    when {
        loadMore == LoadMore.Failed -> {
            Alert(
                text = stringResource(Res.string.rewards_points_load_failed),
                variant = AlertVariant.Danger,
                modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
                action = {
                    Button(text = stringResource(Res.string.rewards_states_retry), onClick = onLoadMore, variant = ButtonVariant.Secondary)
                },
            )
        }

        hasMore -> {
            Box(modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4), contentAlignment = Alignment.Center) { Spinner() }
        }
    }
}

/** How many rows before the end the history asks for its next page. */
private const val LOAD_MORE_AHEAD = 5
