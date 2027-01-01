package com.nothomealone.tasks.rewards.ui

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_gift
import com.nothomealone.resources.ic_shopping_basket
import com.nothomealone.resources.ic_square_check
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.rewards_mobile_buy_back
import com.nothomealone.resources.rewards_mobile_buy_closer
import com.nothomealone.resources.rewards_mobile_buy_needed
import com.nothomealone.resources.rewards_mobile_buy_progress
import com.nothomealone.resources.rewards_mobile_buy_see_tasks
import com.nothomealone.resources.rewards_mobile_buy_text
import com.nothomealone.resources.rewards_mobile_form_available_hint
import com.nothomealone.resources.rewards_mobile_form_buy_yourself
import com.nothomealone.resources.rewards_mobile_form_cost
import com.nothomealone.resources.rewards_mobile_form_delete_text
import com.nothomealone.resources.rewards_mobile_form_description_example
import com.nothomealone.resources.rewards_mobile_form_example
import com.nothomealone.resources.rewards_mobile_form_name
import com.nothomealone.resources.rewards_mobile_form_range
import com.nothomealone.resources.rewards_mobile_form_save
import com.nothomealone.resources.rewards_mobile_form_you_have
import com.nothomealone.resources.rewards_rewards_available
import com.nothomealone.resources.rewards_rewards_buy_confirm
import com.nothomealone.resources.rewards_rewards_cost_invalid
import com.nothomealone.resources.rewards_rewards_create
import com.nothomealone.resources.rewards_rewards_delete_confirm
import com.nothomealone.resources.rewards_rewards_delete_title
import com.nothomealone.resources.rewards_rewards_description
import com.nothomealone.resources.rewards_rewards_missing
import com.nothomealone.resources.rewards_rewards_name_required
import com.nothomealone.resources.rewards_rewards_new
import com.nothomealone.tasks.rewards.data.REWARD_COST_MAX
import com.nothomealone.tasks.rewards.data.REWARD_DESCRIPTION_MAX_LENGTH
import com.nothomealone.tasks.rewards.data.REWARD_NAME_MAX_LENGTH
import com.nothomealone.tasks.rewards.data.Reward
import com.nothomealone.tasks.rewards.data.RewardChanges
import com.nothomealone.tasks.rewards.data.RewardDraft
import com.nothomealone.tasks.rewards.data.RewardProblem
import com.nothomealone.tasks.rewards.data.canAfford
import com.nothomealone.tasks.rewards.data.pointsMissing
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.Meter
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionSwitchRow
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelNameField
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTextField
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.questionPanel
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** The digits of [REWARD_COST_MAX]. */
private const val COST_DIGITS = 5

/** What the empty cost field shows as an example. */
private const val COST_EXAMPLE = 50

/** A reward's form as typed, which outlives the panels that open over it: [reward]'s, or a new one's called [name]. */
@Stable
internal class RewardFields(
    val reward: Reward? = null,
    name: String = "",
) {
    val name = TextFieldState(reward?.name ?: name)
    val cost = TextFieldState(reward?.cost?.toString().orEmpty())
    val description = TextFieldState(reward?.description.orEmpty())
    var active by mutableStateOf(reward?.active ?: true)
    var emoji by mutableStateOf(reward?.emoji.orEmpty())
    val scroll = ScrollState(0)

    /** Saved once with something wrong, so each field says what. */
    var checked by mutableStateOf(false)

    val about: String = reward?.id ?: NEW_REWARD

    val draft: RewardDraft get() = RewardDraft(name.text.toString(), description.text.toString(), cost.text.toString(), emoji)

    val changed: Boolean
        get() = draft != (reward?.let(RewardDraft::of) ?: RewardDraft.Empty) || active != (reward?.active ?: true)
}

/** Saves the form, closes it when nothing changed, or shows what is wrong with it. */
private fun save(
    form: RewardsPanel.Form,
    panels: RewardsPanels,
    actions: RewardsScreenActions,
) {
    val fields = form.fields
    val reward = fields.reward
    if (fields.draft.toNewReward() == null) {
        fields.checked = true
        panels.open = form
    } else if (reward == null) {
        fields.draft.toNewReward()?.let(actions.onCreate)
    } else {
        val changes = fields.draft.changesFrom(reward)?.copy(active = fields.active.takeIf { it != reward.active }) ?: return
        if (changes == RewardChanges()) panels.close() else actions.onChange(reward, changes)
    }
}

/** The row under the form and its options, which leave [onOptions] out so the cross goes back. */
@Composable
private fun SaveRow(
    form: RewardsPanel.Form,
    uiState: RewardsUiState,
    panels: RewardsPanels,
    actions: RewardsScreenActions,
    onOptions: (() -> Unit)? = null,
) {
    DockButtonRow(
        text = stringResource(if (form.fields.reward == null) Res.string.rewards_rewards_create else Res.string.rewards_mobile_form_save),
        onClick = { save(form, panels, actions) },
        onOptions = onOptions,
        enabled = !uiState.around.offline,
        busy = form.fields.about in uiState.busy,
        modifier = Modifier.testTag("reward-form-save"),
    )
}

/** A reward opens ready to change, as there is little to read first. */
@Composable
internal fun rewardFormPanel(
    form: RewardsPanel.Form,
    uiState: RewardsUiState,
    panels: RewardsPanels,
    actions: RewardsScreenActions,
): DockPanel {
    val fields = form.fields
    val reward = fields.reward
    return DockPanel(
        key = "reward-form-${fields.about}",
        title = reward?.name ?: stringResource(Res.string.rewards_rewards_new),
        onClose = panels::close,
        hasUnsavedChanges = fields.changed,
        scroll = fields.scroll,
        row = {
            SaveRow(
                form,
                uiState,
                panels,
                actions,
                onOptions = if (reward == null) null else ({ panels.open = RewardsPanel.FormOptions(form) }),
            )
        },
    ) {
        val problems = if (fields.checked) fields.draft.problems else emptySet()
        PanelNameField(
            state = fields.name,
            placeholder = stringResource(Res.string.rewards_mobile_form_name),
            maxLength = REWARD_NAME_MAX_LENGTH,
            focusOnOpen = reward == null && fields.name.text.isEmpty(),
            modifier = Modifier.testTag("reward-form-name"),
        )
        if (RewardProblem.NameMissing in problems) PanelError(stringResource(Res.string.rewards_rewards_name_required))
        if (reward != null) {
            OptionSwitchRow(
                text = stringResource(Res.string.rewards_rewards_available),
                icon = Res.drawable.ic_shopping_basket,
                checked = fields.active,
                onCheckedChange = { fields.active = it },
                supporting = stringResource(Res.string.rewards_mobile_form_available_hint),
                modifier = Modifier.testTag("reward-form-active"),
            )
        }
        val max = REWARD_COST_MAX.toString()
        val cost = stringResource(Res.string.rewards_mobile_form_cost)
        PanelLabel(cost, value = stringResource(Res.string.rewards_mobile_form_range, max))
        PanelTextField(
            state = fields.cost,
            label = cost,
            placeholder = stringResource(Res.string.rewards_mobile_form_example, COST_EXAMPLE.toString()),
            maxLength = COST_DIGITS,
            digitsOnly = true,
            modifier = Modifier.testTag("reward-form-cost"),
        )
        if (RewardProblem.CostInvalid in problems) PanelError(stringResource(Res.string.rewards_rewards_cost_invalid, max))
        val description = stringResource(Res.string.rewards_rewards_description)
        PanelLabel(description)
        PanelTextField(
            state = fields.description,
            label = description,
            placeholder = stringResource(Res.string.rewards_mobile_form_description_example),
            maxLength = REWARD_DESCRIPTION_MAX_LENGTH,
            modifier = Modifier.testTag("reward-form-description"),
        )
        RewardEmojiPicker(picked = fields.emoji, onPick = { fields.emoji = it })
        OfflineHint(uiState.around.offline)
    }
}

@Composable
internal fun rewardOptionsPanel(
    form: RewardsPanel.Form,
    uiState: RewardsUiState,
    panels: RewardsPanels,
    actions: RewardsScreenActions,
): DockPanel? {
    val reward = form.fields.reward ?: return null
    val online = !uiState.around.offline
    val affordable = canAfford(uiState.ownTotal, reward.cost)
    return DockPanel(
        key = "reward-options",
        title = reward.name,
        onClose = { panels.open = form },
        row = { SaveRow(form, uiState, panels, actions) },
    ) {
        PanelTitle(reward.name)
        if (reward.active) {
            OptionRow(
                text = stringResource(Res.string.rewards_mobile_form_buy_yourself),
                icon = Res.drawable.ic_gift,
                value = stringResource(Res.string.rewards_mobile_form_you_have, numberText(uiState.ownTotal)),
                supporting = if (affordable) null else missingText(uiState.ownTotal, reward),
                enabled = online && affordable,
                onClick = closeThen { panels.open = RewardsPanel.Buy(reward.id, form) },
                modifier = Modifier.testTag("reward-buy-yourself"),
            )
        }
        OptionRow(
            text = stringResource(Res.string.rewards_rewards_delete_confirm),
            icon = Res.drawable.ic_trash_2,
            onClick = closeThen { panels.open = RewardsPanel.Delete(form) },
            destructive = true,
            enabled = online,
            modifier = Modifier.testTag("reward-delete"),
        )
        OfflineHint(!online)
    }
}

/** "35 more points needed". */
@Composable
internal fun missingText(
    total: Int,
    reward: Reward,
): String = counted(Res.plurals.rewards_rewards_missing, pointsMissing(total, reward.cost))

@Composable
internal fun deleteRewardPanel(
    form: RewardsPanel.Form,
    uiState: RewardsUiState,
    panels: RewardsPanels,
    actions: RewardsScreenActions,
): DockPanel? {
    val reward = form.fields.reward ?: return null
    return questionPanel(
        key = "reward-delete",
        title = stringResource(Res.string.rewards_rewards_delete_title, reward.name),
        text = stringResource(Res.string.rewards_mobile_form_delete_text),
        act = stringResource(Res.string.rewards_rewards_delete_confirm),
        onAct = { actions.onDelete(reward) },
        onClose = { panels.open = RewardsPanel.FormOptions(form) },
        busy = reward.id in uiState.busy,
    )
}

/** What [reward] costs and leaves, before the tap that buys it, as buying can't be undone. */
@Composable
internal fun buyPanel(
    reward: Reward,
    panel: RewardsPanel.Buy,
    uiState: RewardsUiState,
    panels: RewardsPanels,
    actions: RewardsScreenActions,
): DockPanel {
    val total = uiState.ownTotal
    val busy = reward.id in uiState.busy
    return DockPanel(
        key = "reward-buy",
        title = reward.name,
        onClose = { panels.open = panel.form },
        row = {
            DockButtonRow(
                text = pluralStringResource(Res.plurals.rewards_rewards_buy_confirm, reward.cost, numberText(reward.cost)),
                icon = Res.drawable.ic_gift,
                onClick = { actions.onBuy(reward) },
                enabled = !uiState.around.offline && (busy || canAfford(total, reward.cost)),
                busy = busy,
                modifier = Modifier.testTag("reward-buy"),
            )
        },
    ) {
        PanelTitle(reward.name, supporting = reward.description.ifBlank { null }, trailing = { RewardTile(reward.emoji) })
        val cost =
            pluralStringResource(
                Res.plurals.rewards_mobile_buy_text,
                reward.cost,
                numberText(reward.cost),
                numberText(total),
                numberText((total - reward.cost).coerceAtLeast(0)),
            )
        // A Parent's own purchase is given at once, so nobody turns it down.
        PanelText(if (uiState.managing) cost else "$cost ${stringResource(Res.string.rewards_mobile_buy_back)}")
        OfflineHint(uiState.around.offline)
    }
}

/** How far a Child is from [reward], and where the points come from. */
@Composable
internal fun shortPanel(
    reward: Reward,
    uiState: RewardsUiState,
    panels: RewardsPanels,
    actions: RewardsScreenActions,
): DockPanel {
    val total = uiState.ownTotal
    val missing = pointsMissing(total, reward.cost)
    return DockPanel(
        key = "reward-short",
        title = reward.name,
        onClose = panels::close,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.rewards_mobile_buy_see_tasks),
                icon = Res.drawable.ic_square_check,
                onClick = closeThen(actions.onSeeTasks),
                modifier = Modifier.testTag("rewards-see-tasks"),
                main = false,
            )
        },
    ) {
        PanelTitle(reward.name, supporting = reward.description.ifBlank { null }, trailing = { RewardTile(reward.emoji) })
        PanelLabel(
            text = pluralStringResource(Res.plurals.rewards_mobile_buy_progress, reward.cost, numberText(total), numberText(reward.cost)),
            value = counted(Res.plurals.rewards_mobile_buy_needed, missing),
        )
        Meter(part = total.coerceAtLeast(0), all = reward.cost)
        PanelText(stringResource(Res.string.rewards_mobile_buy_closer))
    }
}
