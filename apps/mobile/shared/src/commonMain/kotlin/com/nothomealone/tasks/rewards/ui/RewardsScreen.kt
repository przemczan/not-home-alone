package com.nothomealone.tasks.rewards.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_gift
import com.nothomealone.resources.ic_history
import com.nothomealone.resources.ic_trophy
import com.nothomealone.resources.rewards_mobile_history
import com.nothomealone.resources.rewards_mobile_manage
import com.nothomealone.resources.rewards_mobile_to_buy
import com.nothomealone.resources.rewards_name
import com.nothomealone.resources.rewards_points_total
import com.nothomealone.resources.rewards_points_totals
import com.nothomealone.resources.rewards_rewards_bought_by
import com.nothomealone.resources.rewards_rewards_buy
import com.nothomealone.resources.rewards_rewards_buy_body
import com.nothomealone.resources.rewards_rewards_buy_confirm
import com.nothomealone.resources.rewards_rewards_buy_title
import com.nothomealone.resources.rewards_rewards_cancel
import com.nothomealone.resources.rewards_rewards_cost
import com.nothomealone.resources.rewards_rewards_empty_manage
import com.nothomealone.resources.rewards_rewards_empty_manage_title
import com.nothomealone.resources.rewards_rewards_empty_purchases
import com.nothomealone.resources.rewards_rewards_empty_purchases_title
import com.nothomealone.resources.rewards_rewards_empty_shop
import com.nothomealone.resources.rewards_rewards_empty_shop_title
import com.nothomealone.resources.rewards_rewards_empty_waiting
import com.nothomealone.resources.rewards_rewards_empty_waiting_title
import com.nothomealone.resources.rewards_rewards_give_body
import com.nothomealone.resources.rewards_rewards_give_title
import com.nothomealone.resources.rewards_rewards_load_failed
import com.nothomealone.resources.rewards_rewards_mark_given
import com.nothomealone.resources.rewards_rewards_missing
import com.nothomealone.resources.rewards_rewards_my_purchases
import com.nothomealone.resources.rewards_rewards_off
import com.nothomealone.resources.rewards_rewards_purchase_line
import com.nothomealone.resources.rewards_rewards_purchase_refunded_line
import com.nothomealone.resources.rewards_rewards_purchases_load_failed
import com.nothomealone.resources.rewards_rewards_turn_down
import com.nothomealone.resources.rewards_rewards_turn_down_body
import com.nothomealone.resources.rewards_rewards_turn_down_title
import com.nothomealone.resources.rewards_rewards_waiting
import com.nothomealone.resources.rewards_unknown_member
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.states.ScreenState
import com.nothomealone.states.SwitchedOffScreen
import com.nothomealone.tasks.rewards.ManageRewardsRoute
import com.nothomealone.tasks.rewards.PointsHistoryRoute
import com.nothomealone.tasks.rewards.data.PointsTotal
import com.nothomealone.tasks.rewards.data.Purchase
import com.nothomealone.tasks.rewards.data.PurchaseStatus
import com.nothomealone.tasks.rewards.data.Reward
import com.nothomealone.tasks.rewards.data.canAfford
import com.nothomealone.tasks.rewards.data.pointsMissing
import com.nothomealone.tasks.rewards.data.purchasesToAnswer
import com.nothomealone.text.dateText
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.IconTile
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.ListRowChevron
import com.nothomealone.ui.components.MenuItem
import com.nothomealone.ui.components.OverflowMenu
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import kotlin.time.Instant

/**
 * Design 9.5, Points and rewards, pushed from the trophy on Tasks or by a `/rewards` link: [RewardsContent] wired to
 * [viewModel]. The history action opens the member's own points history; a Parent's total opens that member's,
 * and Manage rewards their list of every reward. Switched off while open, it shows design 11.13.
 */
@Composable
fun RewardsScreen(
    navigator: ShellNavigator,
    viewModel: RewardsViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    RewardsNotices(notices = viewModel.notices, snackbar = snackbar)
    RewardsContent(
        uiState = uiState,
        snackbar = snackbar,
        actions =
            RewardsScreenActions(
                onBack = navigator::back,
                onGoToToday = { navigator.openLink("/") },
                onRefresh = viewModel::refresh,
                onOpenHistory = { memberId -> navigator.push(PointsHistoryRoute(memberId)) },
                onManage = { navigator.push(ManageRewardsRoute) },
                onBuy = viewModel::buy,
                onGive = viewModel::give,
                onTurnDown = viewModel::turnDown,
            ),
    )
}

/** What the Rewards screen's controls do: the screen wires them to the view model; tests pass those they follow. */
internal class RewardsScreenActions(
    val onBack: () -> Unit = {},
    /** Design 11.13's Go to Today. */
    val onGoToToday: () -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    /** A member's points history: null for the viewer's own. */
    val onOpenHistory: (memberId: String?) -> Unit = {},
    val onManage: () -> Unit = {},
    /** Buys the reward, once asked. */
    val onBuy: (Reward) -> Unit = {},
    /** Hands a waiting purchase over, once asked. */
    val onGive: (Purchase) -> Unit = {},
    /** Turns a waiting purchase down, giving the buyer, named, their points back, once asked. */
    val onTurnDown: (Purchase, buyer: String) -> Unit = { _, _ -> },
)

/**
 * The rewards as drawn from [uiState] (design 9.5). A Child sees their total with the points waiting for approval
 * beside it, the active rewards, each with Buy while they can afford it or how many more points it needs, and their
 * purchases. A Parent sees everyone's totals instead, "Waiting to hand over" with Mark given and Turn down, the
 * switched-off rewards too, marked as off, and Manage rewards in the overflow. Buying, giving and turning down each
 * ask first in a dialog; [snackbar]'s snackbars say how it went.
 */
@Composable
internal fun RewardsContent(
    uiState: RewardsUiState,
    snackbar: SnackbarHostState,
    actions: RewardsScreenActions,
    modifier: Modifier = Modifier,
) {
    val title = stringResource(Res.string.rewards_name)
    if (uiState.switchedOff) {
        SwitchedOffScreen(module = title, onGoToToday = actions.onGoToToday, onBack = actions.onBack, modifier = modifier)
        return
    }
    var buying by remember { mutableStateOf<Reward?>(null) }
    var giving by remember { mutableStateOf<Purchase?>(null) }
    var turningDown by remember { mutableStateOf<Purchase?>(null) }
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title = title,
            navigation = { TopBarBackButton(onClick = actions.onBack) },
            actions = { TopBarActions(uiState, actions) },
            modifier = Modifier.fillMaxWidth(),
        )
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            ScreenState(
                state = uiState.loaded,
                errorTitle = stringResource(Res.string.rewards_rewards_load_failed),
                onRetry = actions.onRefresh,
                skeleton = { RewardsSkeleton() },
                timeZone = uiState.zone,
            ) { (rewards, totals) ->
                RefreshableLists(onRefresh = actions.onRefresh) {
                    Column(
                        modifier =
                            Modifier
                                .fillMaxSize()
                                .verticalScroll(rememberScrollState())
                                .windowInsetsPadding(WindowInsets.navigationBars)
                                .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space2, bottom = BOTTOM_ROOM)
                                .testTag("rewards-list"),
                        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
                    ) {
                        RewardsBody(
                            uiState = uiState,
                            rewards = rewards,
                            totals = totals,
                            actions = actions,
                            onBuy = { buying = it },
                            onGive = { giving = it },
                            onTurnDown = { turningDown = it },
                        )
                    }
                }
            }
            SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
    }
    buying?.let { reward -> BuyDialog(reward, uiState.ownTotal ?: 0, onBuy = { actions.onBuy(reward) }, onClose = { buying = null }) }
    giving?.let { purchase -> GiveDialog(purchase, buyerOf(uiState, purchase), actions.onGive, onClose = { giving = null }) }
    turningDown?.let { purchase ->
        TurnDownDialog(purchase, buyerOf(uiState, purchase), actions.onTurnDown, onClose = { turningDown = null })
    }
}

/** The history action, and for a Parent Manage rewards in the overflow. */
@Composable
private fun RowScope.TopBarActions(
    uiState: RewardsUiState,
    actions: RewardsScreenActions,
) {
    IconButton(
        icon = Res.drawable.ic_history,
        contentDescription = stringResource(Res.string.rewards_mobile_history),
        onClick = { actions.onOpenHistory(null) },
        modifier = Modifier.testTag("rewards-history"),
    )
    if (uiState.viewer.mayManageRewards) {
        var expanded by remember { mutableStateOf(false) }
        OverflowMenu(expanded = expanded, onExpandedChange = { expanded = it }, modifier = Modifier.testTag("rewards-menu")) {
            MenuItem(text = stringResource(Res.string.rewards_mobile_manage), onClick = actions.onManage)
        }
    }
}

@Composable
private fun RewardsBody(
    uiState: RewardsUiState,
    rewards: List<Reward>,
    totals: List<PointsTotal>,
    actions: RewardsScreenActions,
    onBuy: (Reward) -> Unit,
    onGive: (Purchase) -> Unit,
    onTurnDown: (Purchase) -> Unit,
) {
    val managing = uiState.viewer.mayManageRewards
    val total = uiState.ownTotal ?: 0
    if (uiState.viewer.mayManagePoints) {
        RewardsSectionTitle(stringResource(Res.string.rewards_points_totals))
        Totals(totals = totals, onOpen = actions.onOpenHistory)
    } else {
        PointsTotalCard(total = total, waitingPoints = uiState.waitingPoints)
    }
    if (managing) {
        RewardsSectionTitle(stringResource(Res.string.rewards_rewards_waiting))
        Purchases(uiState.purchases) { purchases ->
            WaitingPurchases(purchasesToAnswer(uiState.viewer.memberId, purchases), uiState, onGive, onTurnDown)
        }
    }
    RewardsSectionTitle(stringResource(Res.string.rewards_mobile_to_buy))
    // The server lists a Child the active ones alone; a Parent's switched-off ones go last.
    val shown = if (managing) rewards.filter { it.active } + rewards.filterNot { it.active } else rewards.filter { it.active }
    RowsCard(
        rows = shown,
        empty = {
            if (managing) {
                EmptyCardText(
                    stringResource(Res.string.rewards_rewards_empty_manage_title),
                    stringResource(Res.string.rewards_rewards_empty_manage),
                )
            } else {
                EmptyCardText(
                    stringResource(Res.string.rewards_rewards_empty_shop_title),
                    stringResource(Res.string.rewards_rewards_empty_shop),
                )
            }
        },
    ) { reward ->
        RewardRow(reward = reward, total = total, busy = reward.id in uiState.busy, onBuy = { onBuy(reward) })
    }
    val own = (uiState.purchases as? LoadState.Content)?.data?.filter { it.memberId == uiState.viewer.memberId }
    // A Parent's own purchases show only once they made any, as on the web.
    if (!managing || !own.isNullOrEmpty()) {
        RewardsSectionTitle(stringResource(Res.string.rewards_rewards_my_purchases))
        Purchases(uiState.purchases) { purchases ->
            OwnPurchases(purchases.filter { it.memberId == uiState.viewer.memberId }, uiState.zone)
        }
    }
}

/** Every member's total, each opening that member's points history. */
@Composable
private fun Totals(
    totals: List<PointsTotal>,
    onOpen: (memberId: String?) -> Unit,
) {
    RowsCard(rows = totals, modifier = Modifier.testTag("rewards-totals")) { total ->
        ListRow(
            title = total.displayName,
            meta = pluralStringResource(Res.plurals.rewards_points_total, total.points, total.points.toString()),
            trailing = { ListRowChevron() },
            onClick = { onOpen(total.memberId) },
            modifier = Modifier.testTag("rewards-total-${total.memberId}"),
        )
    }
}

/** A reward: its cost, Buy while [total] affords it and it is on, or how many more points it needs; off, marked so. */
@Composable
private fun RewardRow(
    reward: Reward,
    total: Int,
    busy: Boolean,
    onBuy: () -> Unit,
) {
    val affordable = reward.active && canAfford(total, reward.cost)
    val cost = pluralStringResource(Res.plurals.rewards_rewards_cost, reward.cost, reward.cost.toString())
    val missing = pointsMissing(total, reward.cost)
    val supporting =
        if (reward.active && !affordable) {
            "$cost · ${pluralStringResource(Res.plurals.rewards_rewards_missing, missing, missing.toString())}"
        } else {
            cost
        }
    ListRow(
        title = reward.name,
        supportingText = supporting,
        leading = { IconTile(icon = Res.drawable.ic_gift, accent = affordable) },
        supporting = if (reward.active) null else ({ Badge(text = stringResource(Res.string.rewards_rewards_off)) }),
        trailing =
            if (affordable) {
                {
                    Button(
                        text = stringResource(Res.string.rewards_rewards_buy),
                        onClick = onBuy,
                        variant = ButtonVariant.Secondary,
                        loading = busy,
                        modifier = Modifier.testTag("reward-buy-${reward.id}"),
                    )
                }
            } else {
                null
            },
        modifier = Modifier.testTag("reward-${reward.id}"),
    )
}

/** The purchases once loaded, a spinner meanwhile, or why they couldn't be. */
@Composable
private fun Purchases(
    state: LoadState<List<Purchase>>,
    content: @Composable (List<Purchase>) -> Unit,
) {
    when (state) {
        is LoadState.Content -> {
            content(state.data)
        }

        is LoadState.Error -> {
            Alert(text = stringResource(Res.string.rewards_rewards_purchases_load_failed), variant = AlertVariant.Danger)
        }

        LoadState.Loading -> {
            Box(modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4), contentAlignment = Alignment.Center) { Spinner() }
        }
    }
}

/** A Parent's purchases waiting to be handed over: who bought each and when, with Turn down and Mark given. */
@Composable
private fun WaitingPurchases(
    purchases: List<Purchase>,
    uiState: RewardsUiState,
    onGive: (Purchase) -> Unit,
    onTurnDown: (Purchase) -> Unit,
) {
    RowsCard(
        rows = purchases,
        modifier = Modifier.testTag("rewards-waiting"),
        empty = {
            EmptyCardText(
                stringResource(Res.string.rewards_rewards_empty_waiting_title),
                stringResource(Res.string.rewards_rewards_empty_waiting),
            )
        },
    ) { purchase ->
        val busy = purchase.id in uiState.busy
        ListRow(
            title = purchase.rewardName,
            supportingText =
                stringResource(Res.string.rewards_rewards_bought_by, buyerOf(uiState, purchase), dayText(purchase.boughtAt, uiState.zone)),
            leading = { IconTile(icon = Res.drawable.ic_trophy, accent = true) },
            supporting = {
                Row(
                    modifier = Modifier.padding(top = NhaSpacing.space2),
                    horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
                ) {
                    Button(
                        text = stringResource(Res.string.rewards_rewards_turn_down),
                        onClick = { onTurnDown(purchase) },
                        variant = ButtonVariant.Ghost,
                        enabled = !busy,
                        modifier = Modifier.testTag("purchase-turn-down-${purchase.id}"),
                    )
                    Button(
                        text = stringResource(Res.string.rewards_rewards_mark_given),
                        onClick = { onGive(purchase) },
                        variant = ButtonVariant.Secondary,
                        loading = busy,
                        modifier = Modifier.testTag("purchase-give-${purchase.id}"),
                    )
                }
            },
            modifier = Modifier.testTag("purchase-${purchase.id}"),
        )
    }
}

/** The member's own purchases, newest first: when each was bought, for how much, and where it stands. */
@Composable
private fun OwnPurchases(
    purchases: List<Purchase>,
    zone: TimeZone,
) {
    RowsCard(
        rows = purchases,
        empty = {
            EmptyCardText(
                stringResource(Res.string.rewards_rewards_empty_purchases_title),
                stringResource(Res.string.rewards_rewards_empty_purchases),
            )
        },
    ) { purchase ->
        val line =
            if (purchase.status == PurchaseStatus.TurnedDown) {
                Res.plurals.rewards_rewards_purchase_refunded_line
            } else {
                Res.plurals.rewards_rewards_purchase_line
            }
        ListRow(
            title = purchase.rewardName,
            supportingText = pluralStringResource(line, purchase.points, dayText(purchase.boughtAt, zone), purchase.points.toString()),
            leading = { IconTile(icon = Res.drawable.ic_trophy, accent = false) },
            trailing = { PurchaseStatusBadge(purchase.status) },
            modifier = Modifier.testTag("purchase-${purchase.id}"),
        )
    }
}

/** Asks before buying: what it costs and what is left after. */
@Composable
private fun BuyDialog(
    reward: Reward,
    total: Int,
    onBuy: () -> Unit,
    onClose: () -> Unit,
) {
    Dialog(
        visible = true,
        title = stringResource(Res.string.rewards_rewards_buy_title, reward.name),
        text =
            pluralStringResource(
                Res.plurals.rewards_rewards_buy_body,
                reward.cost,
                reward.cost.toString(),
                (total - reward.cost).coerceAtLeast(0).toString(),
            ),
        confirm =
            DialogAction(pluralStringResource(Res.plurals.rewards_rewards_buy_confirm, reward.cost, reward.cost.toString())) {
                onBuy()
                onClose()
            },
        dismiss = DialogAction(stringResource(Res.string.rewards_rewards_cancel), onClose),
    )
}

/** Asks before marking [purchase] given, which can't be changed later. */
@Composable
private fun GiveDialog(
    purchase: Purchase,
    buyer: String,
    onGive: (Purchase) -> Unit,
    onClose: () -> Unit,
) {
    Dialog(
        visible = true,
        title = stringResource(Res.string.rewards_rewards_give_title),
        text = stringResource(Res.string.rewards_rewards_give_body, buyer),
        confirm =
            DialogAction(stringResource(Res.string.rewards_rewards_mark_given)) {
                onGive(purchase)
                onClose()
            },
        dismiss = DialogAction(stringResource(Res.string.rewards_rewards_cancel), onClose),
    )
}

/** Asks before turning [purchase] down: the buyer gets its points back. */
@Composable
private fun TurnDownDialog(
    purchase: Purchase,
    buyer: String,
    onTurnDown: (Purchase, String) -> Unit,
    onClose: () -> Unit,
) {
    Dialog(
        visible = true,
        title = stringResource(Res.string.rewards_rewards_turn_down_title),
        text = pluralStringResource(Res.plurals.rewards_rewards_turn_down_body, purchase.points, buyer, purchase.points.toString()),
        confirm =
            DialogAction(stringResource(Res.string.rewards_rewards_turn_down)) {
                onTurnDown(purchase, buyer)
                onClose()
            },
        dismiss = DialogAction(stringResource(Res.string.rewards_rewards_cancel), onClose),
        destructive = true,
    )
}

/** The buyer of [purchase] by name, as the totals list them; one no longer in the family says so. */
@Composable
private fun buyerOf(
    uiState: RewardsUiState,
    purchase: Purchase,
): String = uiState.names[purchase.memberId] ?: stringResource(Res.string.rewards_unknown_member)

/** The day of [instant] in [zone], as "12 Dec 2026". */
@Composable
internal fun dayText(
    instant: Instant,
    zone: TimeZone,
): String = dateText(instant.toLocalDateTime(zone).date).resolve()

/** Room under the last card, so it can scroll clear of a snackbar. */
private val BOTTOM_ROOM = NhaSpacing.space18
