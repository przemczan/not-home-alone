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
import com.nothomealone.resources.rewards_points_add
import com.nothomealone.resources.rewards_points_add_confirm
import com.nothomealone.resources.rewards_points_add_points
import com.nothomealone.resources.rewards_points_adjust_amount
import com.nothomealone.resources.rewards_points_adjust_amount_hint
import com.nothomealone.resources.rewards_points_adjust_amount_invalid
import com.nothomealone.resources.rewards_points_adjust_reason
import com.nothomealone.resources.rewards_points_adjust_reason_required
import com.nothomealone.resources.rewards_points_adjust_title
import com.nothomealone.resources.rewards_points_change
import com.nothomealone.resources.rewards_points_for
import com.nothomealone.resources.rewards_points_reason_hint
import com.nothomealone.resources.rewards_points_take_away
import com.nothomealone.resources.rewards_points_take_away_confirm
import com.nothomealone.resources.rewards_points_take_away_points
import com.nothomealone.tasks.rewards.data.AdjustDirection
import com.nothomealone.tasks.rewards.data.AdjustDraft
import com.nothomealone.tasks.rewards.data.AdjustProblem
import com.nothomealone.tasks.rewards.data.POINTS_ADJUSTMENT_MAX
import com.nothomealone.tasks.rewards.data.POINTS_REASON_MAX_LENGTH
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** Add or take away points, opened at once; [onDismiss] follows once it is off screen. */
@Composable
internal fun AdjustPointsSheet(
    memberName: String,
    onAdjust: (amount: Int, reason: String) -> Unit,
    onDismiss: () -> Unit,
) {
    val state = rememberBottomSheetState()
    LaunchedEffect(state) { state.show() }
    AdjustPointsSheetContent(state = state, memberName = memberName, onAdjust = onAdjust, onDismiss = onDismiss)
}

/**
 * A Parent's change by hand to [memberName]'s points, as the web's: add or take away, the points from 1 to
 * [POINTS_ADJUSTMENT_MAX] and a reason, which shows in the history. Submitted with a field wrong, each says why;
 * once right, [onAdjust] gets the signed amount and the trimmed reason and the sheet closes.
 */
@Composable
internal fun AdjustPointsSheetContent(
    state: BottomSheetState,
    memberName: String,
    onAdjust: (amount: Int, reason: String) -> Unit,
    onDismiss: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val amount = rememberTextFieldState()
    val reason = rememberTextFieldState()
    var direction by remember { mutableStateOf(AdjustDirection.Add) }
    var checked by remember { mutableStateOf(false) }
    val draft = AdjustDraft(direction, amount.text.toString(), reason.text.toString())
    val problems = if (checked) draft.problems else emptySet()
    val count = draft.amountValue
    val submit: () -> Unit = {
        checked = true
        val signed = draft.signedAmount
        if (draft.problems.isEmpty() && signed != null) {
            onAdjust(signed, draft.trimmedReason)
            scope.launch { state.hide() }
        }
    }
    BottomSheet(
        state = state,
        onDismiss = onDismiss,
        title = stringResource(Res.string.rewards_points_adjust_title),
        modifier = Modifier.testTag("rewards-adjust-sheet"),
        footer = {
            val label =
                when {
                    count == null && direction == AdjustDirection.Add -> {
                        stringResource(Res.string.rewards_points_add_points)
                    }

                    count == null -> {
                        stringResource(Res.string.rewards_points_take_away_points)
                    }

                    direction == AdjustDirection.Add -> {
                        pluralStringResource(
                            Res.plurals.rewards_points_add_confirm,
                            count,
                            count.toString(),
                        )
                    }

                    else -> {
                        pluralStringResource(Res.plurals.rewards_points_take_away_confirm, count, count.toString())
                    }
                }
            Button(text = label, onClick = submit, modifier = Modifier.fillMaxWidth().testTag("rewards-adjust-save"))
        },
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            Field(label = stringResource(Res.string.rewards_points_for)) {
                Text(text = memberName, style = NhaTheme.typography.body, color = NhaTheme.colors.foreground)
            }
            Field(label = stringResource(Res.string.rewards_points_change)) {
                val add = stringResource(Res.string.rewards_points_add)
                val takeAway = stringResource(Res.string.rewards_points_take_away)
                SegmentedControl(
                    options = AdjustDirection.entries,
                    selected = direction,
                    onSelectedChange = { direction = it },
                    optionLabel = { if (it == AdjustDirection.Add) add else takeAway },
                    modifier = Modifier.fillMaxWidth().testTag("rewards-adjust-direction"),
                )
            }
            val max = POINTS_ADJUSTMENT_MAX.toString()
            Field(
                label = stringResource(Res.string.rewards_points_adjust_amount),
                hint = stringResource(Res.string.rewards_points_adjust_amount_hint, max),
                error =
                    if (AdjustProblem.AmountInvalid in
                        problems
                    ) {
                        stringResource(Res.string.rewards_points_adjust_amount_invalid, max)
                    } else {
                        null
                    },
            ) { control ->
                Input(
                    state = amount,
                    field = control,
                    modifier = Modifier.testTag("rewards-adjust-amount"),
                    inputTransformation = InputTransformation.maxLength(AMOUNT_MAX_DIGITS),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Next),
                )
            }
            Field(
                label = stringResource(Res.string.rewards_points_adjust_reason),
                hint = stringResource(Res.string.rewards_points_reason_hint),
                error =
                    if (AdjustProblem.ReasonMissing in
                        problems
                    ) {
                        stringResource(Res.string.rewards_points_adjust_reason_required)
                    } else {
                        null
                    },
            ) { control ->
                Input(
                    state = reason,
                    field = control,
                    modifier = Modifier.testTag("rewards-adjust-reason"),
                    singleLine = false,
                    inputTransformation = InputTransformation.maxLength(POINTS_REASON_MAX_LENGTH),
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                )
            }
        }
    }
}

/** The digits of [POINTS_ADJUSTMENT_MAX]: what the amount takes. */
private const val AMOUNT_MAX_DIGITS = 4
