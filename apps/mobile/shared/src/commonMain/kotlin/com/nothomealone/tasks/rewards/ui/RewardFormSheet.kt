package com.nothomealone.tasks.rewards.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.rewards_rewards_add_title
import com.nothomealone.resources.rewards_rewards_available
import com.nothomealone.resources.rewards_rewards_available_hint
import com.nothomealone.resources.rewards_rewards_cost_hint
import com.nothomealone.resources.rewards_rewards_cost_invalid
import com.nothomealone.resources.rewards_rewards_cost_label
import com.nothomealone.resources.rewards_rewards_create
import com.nothomealone.resources.rewards_rewards_description
import com.nothomealone.resources.rewards_rewards_edit_title
import com.nothomealone.resources.rewards_rewards_name
import com.nothomealone.resources.rewards_rewards_name_required
import com.nothomealone.resources.rewards_rewards_optional
import com.nothomealone.resources.rewards_rewards_save
import com.nothomealone.tasks.rewards.data.NewReward
import com.nothomealone.tasks.rewards.data.REWARD_COST_MAX
import com.nothomealone.tasks.rewards.data.REWARD_DESCRIPTION_MAX_LENGTH
import com.nothomealone.tasks.rewards.data.REWARD_NAME_MAX_LENGTH
import com.nothomealone.tasks.rewards.data.Reward
import com.nothomealone.tasks.rewards.data.RewardChanges
import com.nothomealone.tasks.rewards.data.RewardDraft
import com.nothomealone.tasks.rewards.data.RewardProblem
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.components.Switch
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

/** New reward, or Edit the reward for [reward], opened at once; [onDismiss] follows once it is off screen. */
@Composable
internal fun RewardFormSheet(
    reward: Reward?,
    onCreate: (NewReward) -> Unit,
    onChange: (Reward, RewardChanges) -> Unit,
    onDismiss: () -> Unit,
) {
    val state = rememberBottomSheetState()
    LaunchedEffect(state) { state.show() }
    RewardFormSheetContent(state = state, reward = reward, onCreate = onCreate, onChange = onChange, onDismiss = onDismiss)
}

/**
 * A reward's form, as the web's: for an existing [reward], whether it can be bought; its Name, 1 to
 * [REWARD_NAME_MAX_LENGTH] characters once trimmed; its Description, up to [REWARD_DESCRIPTION_MAX_LENGTH]; and its
 * Cost from 1 to [REWARD_COST_MAX] points. Submitted with a field wrong, each says why; once right, [onCreate] gets
 * the new reward, or [onChange] what changed, and the sheet closes.
 */
@Composable
internal fun RewardFormSheetContent(
    state: BottomSheetState,
    reward: Reward?,
    onCreate: (NewReward) -> Unit,
    onChange: (Reward, RewardChanges) -> Unit,
    onDismiss: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val initial = reward?.let(RewardDraft::of) ?: RewardDraft.Empty
    val name = rememberTextFieldState(initial.name)
    val description = rememberTextFieldState(initial.description)
    val cost = rememberTextFieldState(initial.cost)
    var active by remember { mutableStateOf(reward?.active ?: true) }
    var checked by remember { mutableStateOf(false) }
    val draft = RewardDraft(name.text.toString(), description.text.toString(), cost.text.toString())
    val problems = if (checked) draft.problems else emptySet()
    val submit: () -> Unit = {
        checked = true
        if (reward == null) {
            draft.toNewReward()?.let {
                onCreate(it)
                scope.launch { state.hide() }
            }
        } else {
            draft.changesFrom(reward)?.let {
                onChange(reward, it.copy(active = active.takeIf { on -> on != reward.active }))
                scope.launch { state.hide() }
            }
        }
    }
    BottomSheet(
        state = state,
        onDismiss = onDismiss,
        title = stringResource(if (reward == null) Res.string.rewards_rewards_add_title else Res.string.rewards_rewards_edit_title),
        modifier = Modifier.testTag("reward-form"),
        footer = {
            Button(
                text = stringResource(if (reward == null) Res.string.rewards_rewards_create else Res.string.rewards_rewards_save),
                onClick = submit,
                modifier = Modifier.fillMaxWidth().testTag("reward-form-save"),
            )
        },
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            if (reward != null) {
                Column {
                    Switch(
                        checked = active,
                        onCheckedChange = { active = it },
                        label = stringResource(Res.string.rewards_rewards_available),
                        modifier = Modifier.testTag("reward-form-active"),
                    )
                    Text(
                        text = stringResource(Res.string.rewards_rewards_available_hint),
                        style = NhaTheme.typography.bodySm,
                        color = NhaTheme.colors.mutedForeground,
                    )
                }
            }
            Field(
                label = stringResource(Res.string.rewards_rewards_name),
                error = if (RewardProblem.NameMissing in problems) stringResource(Res.string.rewards_rewards_name_required) else null,
            ) { control ->
                Input(
                    state = name,
                    field = control,
                    modifier = Modifier.testTag("reward-form-name"),
                    inputTransformation = InputTransformation.maxLength(REWARD_NAME_MAX_LENGTH),
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Next),
                )
            }
            val descriptionLabel = "${stringResource(
                Res.string.rewards_rewards_description,
            )} ${stringResource(Res.string.rewards_rewards_optional)}"
            Field(label = descriptionLabel) { control ->
                Input(
                    state = description,
                    field = control,
                    modifier = Modifier.testTag("reward-form-description"),
                    singleLine = false,
                    inputTransformation = InputTransformation.maxLength(REWARD_DESCRIPTION_MAX_LENGTH),
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                )
            }
            val max = REWARD_COST_MAX.toString()
            Field(
                label = stringResource(Res.string.rewards_rewards_cost_label),
                hint = stringResource(Res.string.rewards_rewards_cost_hint, max),
                error = if (RewardProblem.CostInvalid in problems) stringResource(Res.string.rewards_rewards_cost_invalid, max) else null,
            ) { control ->
                Input(
                    state = cost,
                    field = control,
                    modifier = Modifier.testTag("reward-form-cost"),
                    inputTransformation = InputTransformation.maxLength(COST_MAX_DIGITS),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Done),
                    onKeyboardAction = { submit() },
                )
            }
        }
    }
}

/** The digits of [REWARD_COST_MAX]: what the cost takes. */
private const val COST_MAX_DIGITS = 5
