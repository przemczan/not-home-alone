package com.nothomealone.tasks.rewards.ui

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_coins
import com.nothomealone.resources.ic_gift
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_square_check
import com.nothomealone.resources.ic_undo_2
import com.nothomealone.resources.rewards_mobile_buy_see_tasks
import com.nothomealone.resources.rewards_mobile_history
import com.nothomealone.resources.rewards_mobile_points_added_by
import com.nothomealone.resources.rewards_mobile_points_approved_by
import com.nothomealone.resources.rewards_mobile_points_bought_at
import com.nothomealone.resources.rewards_mobile_points_empty_text
import com.nothomealone.resources.rewards_mobile_points_empty_title
import com.nothomealone.resources.rewards_mobile_points_getting
import com.nothomealone.resources.rewards_mobile_points_load_failed
import com.nothomealone.resources.rewards_mobile_points_of
import com.nothomealone.resources.rewards_mobile_points_taken_by
import com.nothomealone.resources.rewards_mobile_points_turned_down_by
import com.nothomealone.resources.rewards_mobile_points_undone_by
import com.nothomealone.resources.rewards_mobile_points_yours
import com.nothomealone.resources.rewards_mobile_to_approve
import com.nothomealone.resources.rewards_name
import com.nothomealone.resources.rewards_points_adjust
import com.nothomealone.resources.rewards_points_by_at
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.NotAvailableScreen
import com.nothomealone.states.SwitchedOffScreen
import com.nothomealone.states.loadErrorReason
import com.nothomealone.tasks.rewards.PointsHistoryRoute
import com.nothomealone.tasks.rewards.data.PointsEntry
import com.nothomealone.tasks.rewards.data.PointsEntryKind
import com.nothomealone.tasks.rewards.data.PointsHistory
import com.nothomealone.tasks.rewards.data.PointsTotal
import com.nothomealone.text.pastDayTitle
import com.nothomealone.today.greetingName
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.ListPaging
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.RowsSection
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SectionedList
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.clockText
import com.nothomealone.ui.components.largeText
import com.nothomealone.ui.components.loadedStatus
import com.nothomealone.ui.components.rememberSnackbarHostState
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/** A member's points history, as [route] names it: [PointsHistoryContent] wired to [viewModel]. */
@Composable
fun PointsHistoryScreen(
    route: PointsHistoryRoute,
    navigator: ShellNavigator,
    viewModel: PointsHistoryViewModel = koinViewModel { parametersOf(route) },
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val panels = remember { PointsPanels() }
    RewardsAnswers(viewModel.answers, snackbar, onDone = { panels.change = null })
    PointsHistoryContent(
        uiState = uiState,
        snackbar = snackbar,
        panels = panels,
        actions =
            PointsHistoryActions(
                onBack = navigator::back,
                onGoToToday = { navigator.openLink("/") },
                onRefresh = viewModel::refresh,
                onLoadMore = viewModel::loadMore,
                onChangePoints = viewModel::changePoints,
                // In this one's place, so Back still leaves the histories.
                onPickMember = { navigator.replace(PointsHistoryRoute(it)) },
                onSeeTasks = { navigator.openModule(ModuleKeys.TASKS) },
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
    val onChangePoints: (PointsTotal, amount: Int, reason: String) -> Unit = { _, _, _ -> },
    /** Another member's history. */
    val onPickMember: (memberId: String) -> Unit = {},
    /** The member's own tasks, which bring the points. */
    val onSeeTasks: () -> Unit = {},
)

/** Which of the history's panels is open; the change's fields while it is. */
@Stable
internal class PointsPanels {
    var whose by mutableStateOf(false)
    var change: PointsFields? by mutableStateOf(null)

    /** Also from the row under the other panel, which gives way. */
    fun startChange(memberId: String) {
        whose = false
        change = PointsFields(memberId)
    }
}

/**
 * A member's points history as drawn from [uiState], by day, newest first; older entries load as the list nears its
 * end. A Parent sees anyone's, picks whose from the dots, and adds or takes away points with the wide button. A
 * Child's own leads to their tasks, as only those bring points, and another member's isn't theirs to see.
 */
@Composable
internal fun PointsHistoryContent(
    uiState: PointsHistoryUiState,
    actions: PointsHistoryActions,
    snackbar: SnackbarHostState = rememberSnackbarHostState(),
    panels: PointsPanels = remember { PointsPanels() },
) {
    if (uiState.around.switchedOff) {
        SwitchedOffScreen(stringResource(Res.string.rewards_name), onGoToToday = actions.onGoToToday, onBack = actions.onBack)
        return
    }
    if (uiState.notAvailable) {
        NotAvailableScreen(
            title = stringResource(Res.string.rewards_mobile_history),
            onGoToToday = actions.onGoToToday,
            onBack = actions.onBack,
        )
        return
    }
    val member = uiState.member
    ScreenLayout(
        title =
            when {
                uiState.own -> stringResource(Res.string.rewards_mobile_points_yours)
                member != null -> stringResource(Res.string.rewards_mobile_points_of, greetingName(member.displayName))
                else -> stringResource(Res.string.rewards_mobile_history)
            },
        status = historyStatus(uiState),
        onBack = actions.onBack,
        // At large text the title needs the room.
        trailing = member?.takeUnless { largeText }?.let { { MemberFace(it.memberId, it.displayName, uiState.people) } },
        dock = { dock ->
            Dock(state = dock, snackbar = snackbar, panel = historyPanel(uiState, panels, actions)) {
                HistoryDockRow(uiState, panels, actions)
            }
        },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) { HistoryBody(uiState, actions, padding) }
    }
}

@Composable
private fun historyStatus(uiState: PointsHistoryUiState): ScreenStatus =
    loadedStatus(uiState.history, uiState.around.offline, uiState.around.zone, Res.string.rewards_mobile_points_getting) {
        val parts =
            listOfNotNull(
                uiState.member?.let { pointsText(it.points) },
                uiState.people.toApprove[uiState.memberId]?.let { counted(Res.plurals.rewards_mobile_to_approve, it) },
            )
        ScreenStatus(parts.joinToString(" · "))
    }

@Composable
private fun historyPanel(
    uiState: PointsHistoryUiState,
    panels: PointsPanels,
    actions: PointsHistoryActions,
): DockPanel? {
    val change = panels.change
    return when {
        !uiState.mayChange -> {
            null
        }

        panels.whose -> {
            whosePointsPanel(uiState, onPick = actions.onPickMember, onClose = { panels.whose = false })
        }

        change != null -> {
            changePointsPanel(
                fields = change,
                members = uiState.totals,
                people = uiState.people,
                offline = uiState.around.offline,
                saving = uiState.saving,
                onSave = actions.onChangePoints,
                onClose = { panels.change = null },
                oneMember = true,
            )
        }

        else -> {
            null
        }
    }
}

@Composable
private fun HistoryDockRow(
    uiState: PointsHistoryUiState,
    panels: PointsPanels,
    actions: PointsHistoryActions,
) {
    val onOptions = if (uiState.mayChange) ({ panels.whose = true }) else null
    if (uiState.history is LoadState.Error) {
        TryAgainRow(actions.onRefresh, onOptions)
    } else if (uiState.mayChange) {
        val member = uiState.member
        DockButtonRow(
            text = stringResource(Res.string.rewards_points_adjust),
            onClick = { member?.let { panels.startChange(it.memberId) } },
            onOptions = onOptions,
            enabled = member != null && !uiState.around.offline,
            modifier = Modifier.testTag("points-change"),
        )
    } else {
        DockButtonRow(
            text = stringResource(Res.string.rewards_mobile_buy_see_tasks),
            icon = Res.drawable.ic_square_check,
            onClick = actions.onSeeTasks,
            // Until the viewer is known it could be a Parent's, who adjusts points here.
            enabled = uiState.around.viewer.memberId != null,
            main = false,
        )
    }
}

@Composable
private fun HistoryBody(
    uiState: PointsHistoryUiState,
    actions: PointsHistoryActions,
    padding: PaddingValues,
) {
    when (val history = uiState.history) {
        LoadState.Loading -> {
            ScreenLoading(padding)
        }

        is LoadState.Error -> {
            ScreenMessage(
                icon = Res.drawable.ic_coins,
                title = stringResource(Res.string.rewards_mobile_points_load_failed),
                text = stringResource(loadErrorReason(history.cause)),
                padding = padding,
            )
        }

        is LoadState.Content -> {
            if (history.data.entries.isEmpty()) {
                ScreenMessage(
                    icon = Res.drawable.ic_coins,
                    title = stringResource(Res.string.rewards_mobile_points_empty_title),
                    text = stringResource(Res.string.rewards_mobile_points_empty_text),
                    padding = padding,
                )
            } else {
                HistoryList(history.data, uiState, actions, padding)
            }
        }
    }
}

@Composable
private fun HistoryList(
    history: PointsHistory,
    uiState: PointsHistoryUiState,
    actions: PointsHistoryActions,
    padding: PaddingValues,
) {
    val zone = uiState.around.zone
    val days = remember(history, zone) { history.entries.groupBy { it.createdAt.toLocalDateTime(zone).date } }
    SectionedList(
        sections = days.map { (day, entries) -> RowsSection(day.toString(), pastDayTitle(day, uiState.around.today), entries) },
        keyOf = PointsEntry::id,
        padding = padding,
        paging =
            ListPaging(
                hasMore = history.hasMore,
                loadMore = uiState.loadMore,
                failed = stringResource(Res.string.rewards_mobile_points_load_failed),
                onLoadMore = actions.onLoadMore,
            ),
        modifier = Modifier.testTag("points-history"),
    ) { EntryRow(it, uiState) }
}

/**
 * One change: the task, the reward or the reason, who did what when, and the points with their sign. It opens
 * nothing, so all of it shows.
 */
@Composable
private fun EntryRow(
    entry: PointsEntry,
    uiState: PointsHistoryUiState,
) {
    val time = clockText(entry.createdAt.toLocalDateTime(uiState.around.zone).time)
    val by = uiState.people.members[entry.byMemberId]?.displayName ?: uiState.totals.find { it.memberId == entry.byMemberId }?.displayName
    val kind = stringResource(pointsKindText(entry.kind))
    val (icon, text) = entry.iconAndWords()
    ScreenRow(
        title = entry.taskTitle ?: entry.rewardName ?: entry.reason ?: kind,
        supporting =
            when {
                entry.kind == PointsEntryKind.RewardBought -> stringResource(Res.string.rewards_mobile_points_bought_at, time)
                by != null -> stringResource(text, greetingName(by), time)
                else -> stringResource(Res.string.rewards_points_by_at, kind, time)
            },
        value = signedPoints(entry.amount),
        strongValue = true,
        lead = { LeadTile(icon) },
        wrap = true,
        modifier = Modifier.testTag("points-entry-${entry.id}"),
    )
}

/** A change's icon, and its line with who did it and when. */
private fun PointsEntry.iconAndWords(): Pair<DrawableResource, StringResource> =
    when (kind) {
        PointsEntryKind.TaskApproved -> {
            Res.drawable.ic_square_check to Res.string.rewards_mobile_points_approved_by
        }

        PointsEntryKind.ApprovalUndone -> {
            Res.drawable.ic_undo_2 to Res.string.rewards_mobile_points_undone_by
        }

        PointsEntryKind.ByHand -> {
            Res.drawable.ic_pencil to
                if (amount > 0) Res.string.rewards_mobile_points_added_by else Res.string.rewards_mobile_points_taken_by
        }

        PointsEntryKind.RewardBought -> {
            Res.drawable.ic_gift to Res.string.rewards_mobile_points_bought_at
        }

        PointsEntryKind.RewardRefunded -> {
            Res.drawable.ic_undo_2 to Res.string.rewards_mobile_points_turned_down_by
        }
    }
