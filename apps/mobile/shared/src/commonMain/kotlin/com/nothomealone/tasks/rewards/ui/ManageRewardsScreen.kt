package com.nothomealone.tasks.rewards.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_circle_check
import com.nothomealone.resources.ic_circle_off
import com.nothomealone.resources.ic_ellipsis_vertical
import com.nothomealone.resources.ic_gift
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.rewards_mobile_manage
import com.nothomealone.resources.rewards_name
import com.nothomealone.resources.rewards_rewards_cancel
import com.nothomealone.resources.rewards_rewards_cost
import com.nothomealone.resources.rewards_rewards_delete
import com.nothomealone.resources.rewards_rewards_delete_body
import com.nothomealone.resources.rewards_rewards_delete_confirm
import com.nothomealone.resources.rewards_rewards_delete_title
import com.nothomealone.resources.rewards_rewards_edit
import com.nothomealone.resources.rewards_rewards_empty_manage
import com.nothomealone.resources.rewards_rewards_empty_manage_title
import com.nothomealone.resources.rewards_rewards_load_failed
import com.nothomealone.resources.rewards_rewards_more
import com.nothomealone.resources.rewards_rewards_new
import com.nothomealone.resources.rewards_rewards_off
import com.nothomealone.resources.rewards_rewards_switch_off
import com.nothomealone.resources.rewards_rewards_switch_on
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.states.NotAvailableScreen
import com.nothomealone.states.ScreenState
import com.nothomealone.states.SwitchedOffScreen
import com.nothomealone.tasks.rewards.data.NewReward
import com.nothomealone.tasks.rewards.data.Reward
import com.nothomealone.tasks.rewards.data.RewardChanges
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.IconTile
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.Menu
import com.nothomealone.ui.components.MenuItem
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/** A Parent's Manage rewards: [ManageRewardsContent] wired to [viewModel]. */
@Composable
fun ManageRewardsScreen(
    navigator: ShellNavigator,
    viewModel: RewardsViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    RewardsNotices(notices = viewModel.notices, snackbar = snackbar)
    ManageRewardsContent(
        uiState = uiState,
        snackbar = snackbar,
        actions =
            ManageRewardsActions(
                onBack = navigator::back,
                onGoToToday = { navigator.openLink("/") },
                onRefresh = viewModel::refresh,
                onCreate = viewModel::create,
                onChange = viewModel::change,
                onSwitch = viewModel::switch,
                onDelete = viewModel::delete,
            ),
    )
}

/** What Manage rewards' controls do: the screen wires them to the view model; tests pass those they follow. */
internal class ManageRewardsActions(
    val onBack: () -> Unit = {},
    val onGoToToday: () -> Unit = {},
    val onRefresh: suspend () -> Unit = {},
    val onCreate: (NewReward) -> Unit = {},
    val onChange: (Reward, RewardChanges) -> Unit = { _, _ -> },
    /** Switches a reward off, so nobody can buy it, or on again. */
    val onSwitch: (Reward, active: Boolean) -> Unit = { _, _ -> },
    /** Deletes a reward, once asked. */
    val onDelete: (Reward) -> Unit = {},
)

/**
 * Every reward, the active ones first, as drawn from [uiState], each with its cost and the switched-off ones marked
 * as off. New reward and each reward's Edit open the form in a sheet; its menu switches it off or on, or deletes it
 * once asked. A Child opening it gets design 11.14.
 */
@Composable
internal fun ManageRewardsContent(
    uiState: RewardsUiState,
    snackbar: SnackbarHostState,
    actions: ManageRewardsActions,
    modifier: Modifier = Modifier,
) {
    val title = stringResource(Res.string.rewards_mobile_manage)
    when {
        uiState.switchedOff -> {
            val module = stringResource(Res.string.rewards_name)
            SwitchedOffScreen(module = module, onGoToToday = actions.onGoToToday, onBack = actions.onBack, modifier = modifier)
            return
        }

        uiState.viewer.memberId != null && !uiState.viewer.mayManageRewards -> {
            NotAvailableScreen(title = title, onBack = actions.onBack, modifier = modifier)
            return
        }
    }
    // The form is for a new reward while open with no reward.
    var form by remember { mutableStateOf<RewardForm?>(null) }
    var deleting by remember { mutableStateOf<Reward?>(null) }
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title = title,
            navigation = { TopBarBackButton(onClick = actions.onBack) },
            actions = {
                IconButton(
                    icon = Res.drawable.ic_plus,
                    contentDescription = stringResource(Res.string.rewards_rewards_new),
                    onClick = { form = RewardForm(null) },
                    modifier = Modifier.testTag("rewards-new"),
                )
            },
            modifier = Modifier.fillMaxWidth(),
        )
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            ScreenState(
                state = uiState.rewards,
                errorTitle = stringResource(Res.string.rewards_rewards_load_failed),
                onRetry = actions.onRefresh,
                skeleton = { RewardsSkeleton() },
                isEmpty = { it.isEmpty() },
                empty = {
                    RefreshableLists(onRefresh = actions.onRefresh) {
                        Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
                            EmptyState(
                                icon = Res.drawable.ic_gift,
                                title = stringResource(Res.string.rewards_rewards_empty_manage_title),
                                text = stringResource(Res.string.rewards_rewards_empty_manage),
                                modifier = Modifier.fillMaxWidth().testTag("rewards-manage-empty"),
                            )
                        }
                    }
                },
                timeZone = uiState.zone,
            ) { rewards ->
                RefreshableLists(onRefresh = actions.onRefresh) {
                    Column(
                        modifier =
                            Modifier
                                .fillMaxSize()
                                .verticalScroll(rememberScrollState())
                                .windowInsetsPadding(WindowInsets.navigationBars)
                                .padding(
                                    start = NhaSpacing.space4,
                                    end = NhaSpacing.space4,
                                    top = NhaSpacing.space4,
                                    bottom = NhaSpacing.space18,
                                ).testTag("rewards-manage-list"),
                    ) {
                        RowsCard(rows = rewards.filter { it.active } + rewards.filterNot { it.active }) { reward ->
                            ManagedRewardRow(
                                reward = reward,
                                busy = reward.id in uiState.busy,
                                onEdit = { form = RewardForm(reward) },
                                onSwitch = { actions.onSwitch(reward, !reward.active) },
                                onDelete = { deleting = reward },
                            )
                        }
                    }
                }
            }
            SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
    }
    form?.let { opened ->
        key(opened) {
            RewardFormSheet(reward = opened.reward, onCreate = actions.onCreate, onChange = actions.onChange, onDismiss = { form = null })
        }
    }
    deleting?.let { reward ->
        Dialog(
            visible = true,
            title = stringResource(Res.string.rewards_rewards_delete_title, reward.name),
            text = stringResource(Res.string.rewards_rewards_delete_body),
            confirm =
                DialogAction(stringResource(Res.string.rewards_rewards_delete_confirm)) {
                    actions.onDelete(reward)
                    deleting = null
                },
            dismiss = DialogAction(stringResource(Res.string.rewards_rewards_cancel)) { deleting = null },
            destructive = true,
        )
    }
}

/** The reward form, open on [reward], or on a new reward while null; a new instance each time it opens. */
private class RewardForm(
    val reward: Reward?,
)

/** A reward with its cost, marked as off while switched off, and its menu: Edit, Switch off or on, Delete. */
@Composable
private fun ManagedRewardRow(
    reward: Reward,
    busy: Boolean,
    onEdit: () -> Unit,
    onSwitch: () -> Unit,
    onDelete: () -> Unit,
) {
    var expanded by remember { mutableStateOf(false) }
    ListRow(
        title = reward.name,
        supportingText = pluralStringResource(Res.plurals.rewards_rewards_cost, reward.cost, reward.cost.toString()),
        leading = { IconTile(icon = Res.drawable.ic_gift, accent = reward.active) },
        supporting = if (reward.active) null else ({ Badge(text = stringResource(Res.string.rewards_rewards_off)) }),
        trailing = {
            Menu(
                expanded = expanded,
                onExpandedChange = { expanded = it },
                anchor = {
                    IconButton(
                        icon = Res.drawable.ic_ellipsis_vertical,
                        contentDescription = stringResource(Res.string.rewards_rewards_more, reward.name),
                        onClick = { expanded = !expanded },
                        enabled = !busy,
                        modifier = Modifier.testTag("reward-menu-${reward.id}"),
                    )
                },
            ) {
                MenuItem(text = stringResource(Res.string.rewards_rewards_edit), onClick = onEdit, icon = Res.drawable.ic_pencil)
                MenuItem(
                    text =
                        stringResource(
                            if (reward.active) Res.string.rewards_rewards_switch_off else Res.string.rewards_rewards_switch_on,
                        ),
                    onClick = onSwitch,
                    icon = if (reward.active) Res.drawable.ic_circle_off else Res.drawable.ic_circle_check,
                )
                MenuItem(
                    text = stringResource(Res.string.rewards_rewards_delete),
                    onClick = onDelete,
                    icon = Res.drawable.ic_trash_2,
                    destructive = true,
                )
            }
        },
        modifier = Modifier.testTag("managed-reward-${reward.id}"),
    )
}
