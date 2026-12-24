package com.nothomealone.tasks.rewards.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_coins
import com.nothomealone.resources.ic_gift
import com.nothomealone.resources.ic_history
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_square_check
import com.nothomealone.resources.rewards_mobile_add_typed
import com.nothomealone.resources.rewards_mobile_find
import com.nothomealone.resources.rewards_mobile_find_or_add
import com.nothomealone.resources.rewards_mobile_history
import com.nothomealone.resources.rewards_mobile_needs_connection
import com.nothomealone.resources.rewards_mobile_no_match
import com.nothomealone.resources.rewards_mobile_purchase_bought
import com.nothomealone.resources.rewards_mobile_purchase_left
import com.nothomealone.resources.rewards_mobile_purchase_mark_given
import com.nothomealone.resources.rewards_mobile_purchase_paid
import com.nothomealone.resources.rewards_mobile_purchase_text
import com.nothomealone.resources.rewards_mobile_purchase_turn_down
import com.nothomealone.resources.rewards_mobile_purchase_turn_down_text
import com.nothomealone.resources.rewards_mobile_purchase_turn_down_title
import com.nothomealone.resources.rewards_mobile_tasks_with_points
import com.nothomealone.resources.rewards_name
import com.nothomealone.resources.rewards_points_adjust
import com.nothomealone.resources.rewards_unknown_member
import com.nothomealone.tasks.rewards.data.Purchase
import com.nothomealone.tasks.rewards.data.Reward
import com.nothomealone.tasks.rewards.data.canAfford
import com.nothomealone.text.isFoundBy
import com.nothomealone.text.shortMomentText
import com.nothomealone.today.greetingName
import com.nothomealone.ui.components.DetailRow
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.FOUND_SHOWN
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.NoMatchText
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.questionPanel
import org.jetbrains.compose.resources.stringResource

/** What Rewards can have open in its dock. */
internal sealed interface RewardsPanel {
    data object Options : RewardsPanel

    /** A purchase waiting to be handed over. */
    data class Handover(
        val purchaseId: String,
    ) : RewardsPanel

    data class TurnDown(
        val purchaseId: String,
    ) : RewardsPanel

    /** A Parent's reward to change, or a new one, as [fields] hold it. */
    data class Form(
        val fields: RewardFields,
    ) : RewardsPanel

    data class FormOptions(
        val form: Form,
    ) : RewardsPanel

    data class Delete(
        val form: Form,
    ) : RewardsPanel

    /** What a reward costs and leaves, before it is bought; over a Parent's [form] of it. */
    data class Buy(
        val rewardId: String,
        val form: Form? = null,
    ) : RewardsPanel

    /** What a Child still needs for a reward. */
    data class Short(
        val rewardId: String,
    ) : RewardsPanel

    data class Points(
        val fields: PointsFields,
    ) : RewardsPanel
}

/** Which of the screen's panels is open. */
@Stable
internal class RewardsPanels(
    opened: RewardsPanel? = null,
) {
    var open: RewardsPanel? by mutableStateOf(opened)

    fun close() {
        open = null
    }

    /** An act went well: its panel closes, unless another one is open by now. A form with changes comes back. */
    fun done(answer: RewardsAnswer) {
        val panel = open
        if (panel == null || panel.about != answer.about) return
        open = (panel as? RewardsPanel.Buy)?.form?.takeIf { it.fields.changed }
    }

    private val RewardsPanel.about: String?
        get() =
            when (this) {
                RewardsPanel.Options -> null
                is RewardsPanel.Handover -> purchaseId
                is RewardsPanel.TurnDown -> purchaseId
                is RewardsPanel.Form -> fields.about
                is RewardsPanel.FormOptions -> form.fields.about
                is RewardsPanel.Delete -> form.fields.about
                is RewardsPanel.Buy -> rewardId
                is RewardsPanel.Short -> rewardId
                is RewardsPanel.Points -> POINTS_BY_HAND
            }
}

/** What opening [reward] shows: its form to a Parent, and to a Child what it costs or what they still need. */
internal fun rewardPanelOf(
    reward: Reward,
    uiState: RewardsUiState,
): RewardsPanel =
    when {
        uiState.managing -> RewardsPanel.Form(RewardFields(reward))
        canAfford(uiState.ownTotal, reward.cost) -> RewardsPanel.Buy(reward.id)
        else -> RewardsPanel.Short(reward.id)
    }

/** The panel open, or what the field finds while the member types. */
@Composable
internal fun rewardsPanel(
    panels: RewardsPanels,
    uiState: RewardsUiState,
    find: FindText,
    actions: RewardsScreenActions,
): DockPanel? {
    val open = panels.open?.takeIf { it is RewardsPanel.Options || (uiState.loaded is LoadState.Content && uiState.holds(it)) }
    return when {
        open != null -> openPanel(open, panels, uiState, actions)
        find.open && uiState.loaded is LoadState.Content -> foundPanel(find, uiState, panels)
        else -> null
    }
}

/** Whether the reward, purchase or member [panel] is about is still there. */
private fun RewardsUiState.holds(panel: RewardsPanel): Boolean =
    when (panel) {
        is RewardsPanel.Handover -> toHandOver.any { it.id == panel.purchaseId }
        is RewardsPanel.TurnDown -> toHandOver.any { it.id == panel.purchaseId }
        is RewardsPanel.Buy -> rewards.any { it.id == panel.rewardId }
        is RewardsPanel.Short -> rewards.any { it.id == panel.rewardId }
        is RewardsPanel.Points -> totals.any { it.memberId == panel.fields.memberId }
        RewardsPanel.Options, is RewardsPanel.Form, is RewardsPanel.FormOptions, is RewardsPanel.Delete -> true
    }

/** [panel] as the dock shows it; null once the reward or purchase it is about went. */
@Composable
private fun openPanel(
    panel: RewardsPanel,
    panels: RewardsPanels,
    uiState: RewardsUiState,
    actions: RewardsScreenActions,
): DockPanel? {
    fun purchase(id: String): Purchase? = uiState.toHandOver.find { it.id == id }

    fun reward(id: String): Reward? = uiState.rewards.find { it.id == id }
    return when (panel) {
        RewardsPanel.Options -> {
            optionsPanel(uiState, panels, actions)
        }

        is RewardsPanel.Handover -> {
            purchase(panel.purchaseId)?.let { handoverPanel(it, uiState, panels, actions) }
        }

        is RewardsPanel.TurnDown -> {
            purchase(panel.purchaseId)?.let { turnDownPanel(it, uiState, panels, actions) }
        }

        is RewardsPanel.Form -> {
            rewardFormPanel(panel, uiState, panels, actions)
        }

        is RewardsPanel.FormOptions -> {
            rewardOptionsPanel(panel.form, uiState, panels, actions)
        }

        is RewardsPanel.Delete -> {
            deleteRewardPanel(panel.form, uiState, panels, actions)
        }

        is RewardsPanel.Buy -> {
            reward(panel.rewardId)?.let { buyPanel(it, panel, uiState, panels, actions) }
        }

        is RewardsPanel.Short -> {
            reward(panel.rewardId)?.let { shortPanel(it, uiState, panels, actions) }
        }

        is RewardsPanel.Points -> {
            changePointsPanel(
                fields = panel.fields,
                members = uiState.totals,
                people = uiState.people,
                offline = uiState.around.offline,
                saving = POINTS_BY_HAND in uiState.busy,
                onSave = actions.onChangePoints,
                onClose = panels::close,
            )
        }
    }
}

@Composable
private fun optionsPanel(
    uiState: RewardsUiState,
    panels: RewardsPanels,
    actions: RewardsScreenActions,
): DockPanel {
    val title = stringResource(Res.string.rewards_name)
    val first = uiState.totals.firstOrNull()?.memberId
    return DockPanel(key = "rewards-options", title = title, onClose = panels::close) {
        PanelTitle(title)
        if (first != null) {
            OptionRow(
                text = stringResource(Res.string.rewards_points_adjust),
                icon = Res.drawable.ic_plus,
                onClick = closeThen { panels.open = RewardsPanel.Points(PointsFields(first)) },
                modifier = Modifier.testTag("rewards-change-points"),
            )
        }
        OptionRow(
            text = stringResource(Res.string.rewards_mobile_history),
            icon = Res.drawable.ic_history,
            onClick = closeThen { actions.onOpenHistory(first) },
            modifier = Modifier.testTag("rewards-history"),
        )
        OptionRow(
            text = stringResource(Res.string.rewards_mobile_tasks_with_points),
            icon = Res.drawable.ic_square_check,
            onClick = closeThen(actions.onTasksWithPoints),
            modifier = Modifier.testTag("rewards-tasks"),
        )
    }
}

/** Handing over is one tap, as the buyer has paid; turning down gives the points back, so it asks first. */
@Composable
private fun handoverPanel(
    purchase: Purchase,
    uiState: RewardsUiState,
    panels: RewardsPanels,
    actions: RewardsScreenActions,
): DockPanel {
    val buyer = uiState.buyerOf(purchase)
    val name = greetingName(buyer)
    val offline = uiState.around.offline
    return DockPanel(
        key = "purchase-${purchase.id}",
        title = purchase.rewardName,
        onClose = panels::close,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.rewards_mobile_purchase_mark_given),
                icon = Res.drawable.ic_gift,
                onClick = { actions.onGive(purchase, buyer) },
                enabled = !offline,
                busy = purchase.id in uiState.busy,
                choices =
                    listOfNotNull(
                        DockChoice(stringResource(Res.string.rewards_mobile_purchase_turn_down)) {
                            panels.open = RewardsPanel.TurnDown(purchase.id)
                        }.takeUnless { offline },
                    ),
            )
        },
    ) {
        PanelTitle(
            title = purchase.rewardName,
            supporting =
                stringResource(
                    Res.string.rewards_mobile_purchase_bought,
                    name,
                    shortMomentText(purchase.boughtAt, uiState.around.zone, uiState.around.today),
                ),
            trailing = { MemberFace(purchase.memberId, buyer, uiState.people) },
        )
        PanelText(stringResource(Res.string.rewards_mobile_purchase_text, name))
        DetailRow(
            text = counted(Res.plurals.rewards_mobile_purchase_paid, purchase.points, name),
            icon = Res.drawable.ic_coins,
            supporting =
                uiState.totals.find { it.memberId == purchase.memberId }?.let {
                    counted(Res.plurals.rewards_mobile_purchase_left, it.points)
                },
        )
        OfflineHint(offline)
    }
}

@Composable
private fun turnDownPanel(
    purchase: Purchase,
    uiState: RewardsUiState,
    panels: RewardsPanels,
    actions: RewardsScreenActions,
): DockPanel {
    val buyer = uiState.buyerOf(purchase)
    return questionPanel(
        key = "purchase-turn-down",
        title = stringResource(Res.string.rewards_mobile_purchase_turn_down_title, purchase.rewardName),
        text = counted(Res.plurals.rewards_mobile_purchase_turn_down_text, purchase.points, greetingName(buyer)),
        act = stringResource(Res.string.rewards_mobile_purchase_turn_down),
        onAct = { actions.onTurnDown(purchase, buyer) },
        onClose = { panels.open = RewardsPanel.Handover(purchase.id) },
        busy = purchase.id in uiState.busy,
    )
}

/** Over the field while the member types: the rewards of that name, then a new one when they may add it. */
@Composable
private fun foundPanel(
    find: FindText,
    uiState: RewardsUiState,
    panels: RewardsPanels,
): DockPanel {
    val text = find.text
    val managing = uiState.managing
    val found = uiState.rewards.filter { it.name.isFoundBy(text) }.take(FOUND_SHOWN)
    return DockPanel(
        key = "rewards-found",
        title = stringResource(if (managing) Res.string.rewards_mobile_find_or_add else Res.string.rewards_mobile_find),
        onClose = find::close,
        keepsTyping = true,
    ) {
        val dock = LocalDockState.current
        found.forEach { reward ->
            RewardRow(reward, uiState, onOpen = {
                find.clear()
                dock.closeThen { panels.open = rewardPanelOf(reward, uiState) }
            }, tag = "reward-found")
        }
        if (managing) {
            OptionRow(
                text = stringResource(Res.string.rewards_mobile_add_typed, text),
                icon = Res.drawable.ic_plus,
                onClick = {
                    find.clear()
                    dock.closeThen { panels.startNew(text) }
                },
                modifier = Modifier.testTag("rewards-add-typed"),
            )
        } else if (found.isEmpty()) {
            NoMatchText(stringResource(Res.string.rewards_mobile_no_match))
        }
    }
}

/** The form of a new reward, called [name] so far. */
internal fun RewardsPanels.startNew(name: String = "") {
    open = RewardsPanel.Form(RewardFields(name = name))
}

/** Why a panel's button is grey. */
@Composable
internal fun OfflineHint(offline: Boolean) {
    if (offline) PanelHint(stringResource(Res.string.rewards_mobile_needs_connection))
}

/** The buyer of [purchase] by name; one no longer in the family says so. */
@Composable
internal fun RewardsUiState.buyerOf(purchase: Purchase): String =
    totals.find { it.memberId == purchase.memberId }?.displayName
        ?: people.members[purchase.memberId]?.displayName
        ?: stringResource(Res.string.rewards_unknown_member)
