package com.nothomealone.tasks.rewards.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_history
import com.nothomealone.resources.ic_trophy
import com.nothomealone.resources.rewards_mobile_bought
import com.nothomealone.resources.rewards_mobile_child_bought
import com.nothomealone.resources.rewards_mobile_child_can_buy
import com.nothomealone.resources.rewards_mobile_child_keep_collecting
import com.nothomealone.resources.rewards_mobile_child_none_within_reach
import com.nothomealone.resources.rewards_mobile_child_waiting
import com.nothomealone.resources.rewards_mobile_child_within_reach
import com.nothomealone.resources.rewards_mobile_empty_text
import com.nothomealone.resources.rewards_mobile_empty_title
import com.nothomealone.resources.rewards_mobile_find
import com.nothomealone.resources.rewards_mobile_find_or_add
import com.nothomealone.resources.rewards_mobile_getting
import com.nothomealone.resources.rewards_mobile_history
import com.nothomealone.resources.rewards_mobile_load_failed
import com.nothomealone.resources.rewards_mobile_name_first
import com.nothomealone.resources.rewards_mobile_offline_field
import com.nothomealone.resources.rewards_mobile_to_buy
import com.nothomealone.resources.rewards_mobile_to_hand_over
import com.nothomealone.resources.rewards_name
import com.nothomealone.resources.rewards_points_unit
import com.nothomealone.resources.rewards_rewards_empty_manage_title
import com.nothomealone.resources.rewards_rewards_empty_shop
import com.nothomealone.resources.rewards_rewards_empty_shop_title
import com.nothomealone.resources.rewards_rewards_empty_waiting_title
import com.nothomealone.resources.rewards_rewards_new
import com.nothomealone.resources.rewards_tabs_points
import com.nothomealone.shell.MainScreenDock
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.SwitchedOffScreen
import com.nothomealone.states.loadErrorReason
import com.nothomealone.tasks.EveryonesTasksRoute
import com.nothomealone.tasks.rewards.PointsHistoryRoute
import com.nothomealone.tasks.rewards.data.NewReward
import com.nothomealone.tasks.rewards.data.PointsTotal
import com.nothomealone.tasks.rewards.data.Purchase
import com.nothomealone.tasks.rewards.data.REWARD_NAME_MAX_LENGTH
import com.nothomealone.tasks.rewards.data.Reward
import com.nothomealone.tasks.rewards.data.RewardChanges
import com.nothomealone.tasks.rewards.data.canAfford
import com.nothomealone.ui.components.BigNumber
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.EmptyMessage
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.RowsSection
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SectionedList
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.loadedStatus
import com.nothomealone.ui.components.rememberFindText
import com.nothomealone.ui.components.rememberSnackbarHostState
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import kotlin.math.absoluteValue

/** Rewards: [RewardsContent] wired to [viewModel]. */
@Composable
fun RewardsScreen(
    navigator: ShellNavigator,
    viewModel: RewardsViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val panels = remember { RewardsPanels() }
    RewardsAnswers(viewModel.answers, snackbar, onDone = panels::done)
    RewardsContent(
        uiState = uiState,
        snackbar = snackbar,
        panels = panels,
        actions =
            RewardsScreenActions(
                onBack = navigator::back,
                onGoToToday = { navigator.openLink("/") },
                onRefresh = viewModel::refresh,
                onOpenHistory = { memberId -> navigator.push(PointsHistoryRoute(memberId)) },
                onTasksWithPoints = { navigator.push(EveryonesTasksRoute) },
                onSeeTasks = { navigator.openModule(ModuleKeys.TASKS) },
                onBuy = viewModel::buy,
                onGive = viewModel::give,
                onTurnDown = viewModel::turnDown,
                onCreate = viewModel::create,
                onChange = viewModel::change,
                onDelete = viewModel::delete,
                onChangePoints = viewModel::changePoints,
            ),
    )
}

/** What Rewards' controls do: the screen wires them to the view model; tests pass those they follow. */
internal class RewardsScreenActions(
    val onBack: () -> Unit = {},
    /** From a screen of Rewards switched off. */
    val onGoToToday: () -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    /** A member's points history: null for the viewer's own. */
    val onOpenHistory: (memberId: String?) -> Unit = {},
    /** Everyone's tasks, where a Parent gives them points. */
    val onTasksWithPoints: () -> Unit = {},
    /** The member's own tasks. */
    val onSeeTasks: () -> Unit = {},
    val onBuy: (Reward) -> Unit = {},
    /** Hands a waiting purchase over to its buyer, named. */
    val onGive: (Purchase, buyer: String) -> Unit = { _, _ -> },
    /** Turns a waiting purchase down, once asked, giving its buyer, named, their points back. */
    val onTurnDown: (Purchase, buyer: String) -> Unit = { _, _ -> },
    val onCreate: (NewReward) -> Unit = {},
    val onChange: (Reward, RewardChanges) -> Unit = { _, _ -> },
    /** Deletes a reward, once asked. */
    val onDelete: (Reward) -> Unit = {},
    /** Adds points to a member, or takes them away below 0. */
    val onChangePoints: (PointsTotal, amount: Int, reason: String) -> Unit = { _, _, _ -> },
)

/**
 * Rewards as drawn from [uiState]. A Parent sees what to hand over first, then everyone's points, then the rewards,
 * and does everything about them here; the dock's field finds a reward or starts a new one. A Child sees their own
 * points and what they can buy, what to collect for, and what they bought; the field only finds.
 */
@Composable
internal fun RewardsContent(
    uiState: RewardsUiState,
    actions: RewardsScreenActions,
    snackbar: SnackbarHostState = rememberSnackbarHostState(),
    panels: RewardsPanels = remember { RewardsPanels() },
) {
    if (uiState.around.switchedOff) {
        SwitchedOffScreen(stringResource(Res.string.rewards_name), onGoToToday = actions.onGoToToday, onBack = actions.onBack)
        return
    }
    val find = rememberFindText()
    ScreenLayout(
        title = stringResource(Res.string.rewards_name),
        status = rewardsStatus(uiState),
        dock = { dock ->
            MainScreenDock(state = dock, snackbar = snackbar, panel = rewardsPanel(panels, uiState, find, actions)) {
                RewardsDockRow(uiState, find, panels, actions)
            }
        },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) { RewardsBody(uiState, panels, actions, padding) }
    }
}

@Composable
private fun rewardsStatus(uiState: RewardsUiState): ScreenStatus =
    loadedStatus(uiState.loaded, uiState.around.offline, uiState.around.zone, Res.string.rewards_mobile_getting) {
        ScreenStatus(if (uiState.managing) parentStatus(uiState) else childStatus(uiState))
    }

@Composable
private fun parentStatus(uiState: RewardsUiState): String {
    val waiting = uiState.toHandOver.size
    return when {
        waiting > 0 -> pluralStringResource(Res.plurals.rewards_mobile_to_hand_over, waiting, waiting)
        uiState.rewards.isEmpty() -> stringResource(Res.string.rewards_rewards_empty_manage_title)
        else -> stringResource(Res.string.rewards_rewards_empty_waiting_title)
    }
}

@Composable
private fun childStatus(uiState: RewardsUiState): String {
    val toApprove = uiState.ownToApprove
    val withinReach = uiState.rewards.count { canAfford(uiState.ownTotal, it.cost) }
    return when {
        toApprove > 0 -> counted(Res.plurals.rewards_mobile_child_waiting, toApprove)
        uiState.rewards.isEmpty() -> stringResource(Res.string.rewards_rewards_empty_manage_title)
        withinReach > 0 -> pluralStringResource(Res.plurals.rewards_mobile_child_within_reach, withinReach, withinReach)
        else -> stringResource(Res.string.rewards_mobile_child_none_within_reach)
    }
}

@Composable
private fun RewardsDockRow(
    uiState: RewardsUiState,
    find: FindText,
    panels: RewardsPanels,
    actions: RewardsScreenActions,
) {
    val onOptions = if (uiState.managing) ({ panels.open = RewardsPanel.Options }) else null
    if (uiState.loaded is LoadState.Error) {
        TryAgainRow(actions.onRefresh, onOptions)
    } else if (uiState.managing) {
        val offline = uiState.around.offline
        val none = uiState.loaded is LoadState.Content && uiState.rewards.isEmpty()
        DockFieldRow(
            state = find.input,
            onFocus = find::reopen,
            placeholder =
                stringResource(
                    when {
                        offline -> Res.string.rewards_mobile_offline_field
                        none -> Res.string.rewards_mobile_name_first
                        else -> Res.string.rewards_mobile_find_or_add
                    },
                ),
            sendLabel = stringResource(Res.string.rewards_rewards_new),
            onSend = panels::startNew,
            onOptions = onOptions,
            fullForm = DockAction(stringResource(Res.string.rewards_rewards_new)) { panels.startNew() },
            enabled = !offline,
            maxLength = REWARD_NAME_MAX_LENGTH,
        )
    } else {
        DockFieldRow(
            state = find.input,
            onFocus = find::reopen,
            placeholder = stringResource(Res.string.rewards_mobile_find),
            secondary =
                DockAction(stringResource(Res.string.rewards_mobile_history), Res.drawable.ic_history) { actions.onOpenHistory(null) },
            maxLength = REWARD_NAME_MAX_LENGTH,
        )
    }
}

/** A row of the list, of whichever section. */
private sealed interface RewardsItem {
    val key: String

    data class ToHandOver(
        val purchase: Purchase,
    ) : RewardsItem {
        override val key = "waiting-${purchase.id}"
    }

    data class Points(
        val total: PointsTotal,
    ) : RewardsItem {
        override val key = "points-${total.memberId}"
    }

    data class ToBuy(
        val reward: Reward,
    ) : RewardsItem {
        override val key = "reward-${reward.id}"
    }

    data class Bought(
        val purchase: Purchase,
    ) : RewardsItem {
        override val key = "bought-${purchase.id}"
    }
}

@Composable
private fun RewardsBody(
    uiState: RewardsUiState,
    panels: RewardsPanels,
    actions: RewardsScreenActions,
    padding: PaddingValues,
) {
    when (uiState.loaded) {
        LoadState.Loading -> {
            ScreenLoading(padding)
        }

        is LoadState.Error -> {
            ScreenMessage(
                icon = Res.drawable.ic_trophy,
                title = stringResource(Res.string.rewards_mobile_load_failed),
                text = stringResource(loadErrorReason(uiState.loaded.cause)),
                padding = padding,
            )
        }

        is LoadState.Content -> {
            if (uiState.managing && uiState.rewards.isEmpty() && uiState.toHandOver.isEmpty()) {
                ScreenMessage(
                    icon = Res.drawable.ic_trophy,
                    title = stringResource(Res.string.rewards_mobile_empty_title),
                    text = stringResource(Res.string.rewards_mobile_empty_text),
                    padding = padding,
                )
            } else {
                SectionedList(
                    sections = if (uiState.managing) parentSections(uiState) else childSections(uiState),
                    keyOf = RewardsItem::key,
                    padding = padding,
                    before = if (uiState.managing) null else ({ OwnPoints(uiState) }),
                ) { item -> ItemRow(item, uiState, panels, actions) }
            }
        }
    }
}

@Composable
private fun ItemRow(
    item: RewardsItem,
    uiState: RewardsUiState,
    panels: RewardsPanels,
    actions: RewardsScreenActions,
) {
    when (item) {
        is RewardsItem.ToHandOver -> {
            ToHandOverRow(item.purchase, uiState, onOpen = { panels.open = RewardsPanel.Handover(item.purchase.id) })
        }

        is RewardsItem.Points -> {
            MemberPointsRow(item.total, uiState.people, onOpen = { actions.onOpenHistory(item.total.memberId) })
        }

        is RewardsItem.ToBuy -> {
            RewardRow(item.reward, uiState, onOpen = { panels.open = rewardPanelOf(item.reward, uiState) })
        }

        is RewardsItem.Bought -> {
            BoughtRow(item.purchase, uiState.around)
        }
    }
}

@Composable
private fun parentSections(uiState: RewardsUiState): List<RowsSection<RewardsItem>> =
    listOf(
        RowsSection(
            key = "waiting",
            title = stringResource(Res.string.rewards_mobile_bought),
            rows = uiState.toHandOver.map(RewardsItem::ToHandOver),
            count = uiState.toHandOver.size,
        ),
        RowsSection(key = "points", title = stringResource(Res.string.rewards_tabs_points), rows = uiState.totals.map(RewardsItem::Points)),
        RowsSection(
            key = "to-buy",
            title = stringResource(Res.string.rewards_mobile_to_buy),
            rows = uiState.rewards.map(RewardsItem::ToBuy),
            count = uiState.rewards.size,
        ),
    )

@Composable
private fun childSections(uiState: RewardsUiState): List<RowsSection<RewardsItem>> {
    val (affordable, others) = uiState.rewards.partition { canAfford(uiState.ownTotal, it.cost) }
    return listOf(
        RowsSection("can-buy", stringResource(Res.string.rewards_mobile_child_can_buy), affordable.map(RewardsItem::ToBuy)),
        // The nearest first.
        RowsSection(
            key = "keep-collecting",
            title = stringResource(Res.string.rewards_mobile_child_keep_collecting),
            rows = others.sortedBy { it.cost }.map(RewardsItem::ToBuy),
        ),
        RowsSection("bought", stringResource(Res.string.rewards_mobile_child_bought), uiState.ownPurchases.map(RewardsItem::Bought)),
    )
}

/** A Child's own points over what they can do with them, and why there is nothing to buy while there isn't. */
@Composable
private fun OwnPoints(uiState: RewardsUiState) {
    val total = uiState.ownTotal
    Column {
        BigNumber(value = numberText(total), unit = pluralStringResource(Res.plurals.rewards_points_unit, total.absoluteValue))
        if (uiState.rewards.isEmpty()) {
            EmptyMessage(
                icon = Res.drawable.ic_trophy,
                title = stringResource(Res.string.rewards_rewards_empty_shop_title),
                text = stringResource(Res.string.rewards_rewards_empty_shop),
            )
        }
    }
}
