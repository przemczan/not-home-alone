package com.nothomealone.tasks.rewards.ui

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.resources.Res
import com.nothomealone.resources.rewards_mobile_form_example
import com.nothomealone.resources.rewards_mobile_form_range
import com.nothomealone.resources.rewards_mobile_points_add_for
import com.nothomealone.resources.rewards_mobile_points_add_some_for
import com.nothomealone.resources.rewards_mobile_points_now
import com.nothomealone.resources.rewards_mobile_points_of
import com.nothomealone.resources.rewards_mobile_points_reason_example
import com.nothomealone.resources.rewards_mobile_points_reason_hint
import com.nothomealone.resources.rewards_mobile_points_take_from
import com.nothomealone.resources.rewards_mobile_points_take_some_from
import com.nothomealone.resources.rewards_mobile_points_whose
import com.nothomealone.resources.rewards_points_add
import com.nothomealone.resources.rewards_points_adjust
import com.nothomealone.resources.rewards_points_adjust_amount
import com.nothomealone.resources.rewards_points_adjust_amount_invalid
import com.nothomealone.resources.rewards_points_adjust_reason
import com.nothomealone.resources.rewards_points_adjust_reason_required
import com.nothomealone.resources.rewards_points_for
import com.nothomealone.resources.rewards_points_take_away
import com.nothomealone.tasks.rewards.data.AdjustDirection
import com.nothomealone.tasks.rewards.data.AdjustDraft
import com.nothomealone.tasks.rewards.data.AdjustProblem
import com.nothomealone.tasks.rewards.data.POINTS_ADJUSTMENT_MAX
import com.nothomealone.tasks.rewards.data.POINTS_REASON_MAX_LENGTH
import com.nothomealone.tasks.rewards.data.PointsTotal
import com.nothomealone.today.greetingName
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.ChipGroup
import com.nothomealone.ui.components.ChoiceChip
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelTextField
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PickRow
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.theme.NhaSpacing
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** The digits of [POINTS_ADJUSTMENT_MAX]. */
private const val AMOUNT_DIGITS = 4

/** What the empty points field shows as an example. */
private const val AMOUNT_EXAMPLE = 10

/** A change of points by hand as typed, for the member picked. */
@Stable
internal class PointsFields(
    memberId: String,
) {
    var memberId by mutableStateOf(memberId)
    var direction by mutableStateOf(AdjustDirection.Add)
    val amount = TextFieldState()
    val reason = TextFieldState()

    /** Saved once with something wrong, so each field says what. */
    var checked by mutableStateOf(false)

    val draft: AdjustDraft get() = AdjustDraft(direction, amount.text.toString(), reason.text.toString())

    val changed: Boolean get() = amount.text.isNotEmpty() || reason.text.isNotEmpty()
}

/**
 * Adds or takes away points of one of [members], with a reason. With [oneMember], as over that member's history, the
 * panel is about them; else it asks whose points they are.
 */
@Composable
internal fun changePointsPanel(
    fields: PointsFields,
    members: List<PointsTotal>,
    people: RewardsPeople,
    offline: Boolean,
    saving: Boolean,
    onSave: (PointsTotal, amount: Int, reason: String) -> Unit,
    onClose: () -> Unit,
    oneMember: Boolean = false,
): DockPanel? {
    val member = members.find { it.memberId == fields.memberId } ?: return null
    val name = greetingName(member.displayName)
    val title =
        if (oneMember) stringResource(Res.string.rewards_mobile_points_of, name) else stringResource(Res.string.rewards_points_adjust)
    return DockPanel(
        key = "points-change",
        title = title,
        onClose = onClose,
        hasUnsavedChanges = fields.changed,
        row = {
            DockButtonRow(
                text = changeText(fields.draft, name),
                onClick = {
                    val draft = fields.draft
                    val amount = draft.signedAmount
                    if (draft.problems.isEmpty() && amount != null) {
                        onSave(member, amount, draft.trimmedReason)
                    } else {
                        fields.checked = true
                    }
                },
                enabled = !offline,
                busy = saving,
                modifier = Modifier.testTag("points-change-save"),
            )
        },
    ) {
        val now = counted(Res.plurals.rewards_mobile_points_now, member.points)
        if (oneMember) {
            PanelTitle(title, supporting = now, trailing = { MemberFace(member.memberId, member.displayName, people) })
        } else {
            PanelTitle(title)
            PanelLabel(stringResource(Res.string.rewards_points_for), value = now)
            WhoseChips(fields, members, people)
        }
        Direction(fields)
        ChangeFields(fields)
        OfflineHint(offline)
    }
}

/** What the wide button does, in full once the amount is right. */
@Composable
private fun changeText(
    draft: AdjustDraft,
    name: String,
): String {
    val adds = draft.direction == AdjustDirection.Add
    val amount =
        draft.amountValue
            ?: return stringResource(
                if (adds) Res.string.rewards_mobile_points_add_some_for else Res.string.rewards_mobile_points_take_some_from,
                name,
            )
    return pluralStringResource(
        if (adds) Res.plurals.rewards_mobile_points_add_for else Res.plurals.rewards_mobile_points_take_from,
        amount,
        numberText(amount),
        name,
    )
}

@Composable
private fun WhoseChips(
    fields: PointsFields,
    members: List<PointsTotal>,
    people: RewardsPeople,
) {
    ChipGroup {
        members.forEach { member ->
            ChoiceChip(
                text = greetingName(member.displayName),
                selected = member.memberId == fields.memberId,
                onSelectedChange = { fields.memberId = member.memberId },
                onlyOne = true,
                leading = { MemberFace(member.memberId, member.displayName, people, AvatarSize.Xs) },
                modifier = Modifier.testTag("points-change-for-${member.memberId}"),
            )
        }
    }
}

@Composable
private fun Direction(fields: PointsFields) {
    val add = stringResource(Res.string.rewards_points_add)
    val takeAway = stringResource(Res.string.rewards_points_take_away)
    SegmentedControl(
        options = AdjustDirection.entries,
        selected = fields.direction,
        onSelectedChange = { fields.direction = it },
        optionLabel = { if (it == AdjustDirection.Add) add else takeAway },
        modifier = Modifier.fillMaxWidth().padding(vertical = NhaSpacing.space2),
    )
}

@Composable
private fun ChangeFields(fields: PointsFields) {
    val problems = if (fields.checked) fields.draft.problems else emptySet()
    val max = POINTS_ADJUSTMENT_MAX.toString()
    val points = stringResource(Res.string.rewards_points_adjust_amount)
    PanelLabel(points, value = stringResource(Res.string.rewards_mobile_form_range, max))
    PanelTextField(
        state = fields.amount,
        label = points,
        placeholder = stringResource(Res.string.rewards_mobile_form_example, AMOUNT_EXAMPLE.toString()),
        maxLength = AMOUNT_DIGITS,
        digitsOnly = true,
        focusOnOpen = !fields.changed,
        modifier = Modifier.testTag("points-change-amount"),
    )
    if (AdjustProblem.AmountInvalid in problems) PanelError(stringResource(Res.string.rewards_points_adjust_amount_invalid, max))
    val reason = stringResource(Res.string.rewards_points_adjust_reason)
    PanelLabel(reason, value = stringResource(Res.string.rewards_mobile_points_reason_hint))
    PanelTextField(
        state = fields.reason,
        label = reason,
        placeholder = stringResource(Res.string.rewards_mobile_points_reason_example),
        maxLength = POINTS_REASON_MAX_LENGTH,
        modifier = Modifier.testTag("points-change-reason"),
    )
    if (AdjustProblem.ReasonMissing in problems) PanelError(stringResource(Res.string.rewards_points_adjust_reason_required))
}

/** Whose history a Parent looks at, with everyone's points. */
@Composable
internal fun whosePointsPanel(
    uiState: PointsHistoryUiState,
    onPick: (memberId: String) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.rewards_mobile_points_whose)
    return DockPanel(key = "points-whose", title = title, onClose = onClose) {
        PanelTitle(title)
        uiState.totals.forEach { member ->
            PickRow(
                text = greetingName(member.displayName),
                picked = member.memberId == uiState.memberId,
                onPick = {
                    onClose()
                    if (member.memberId != uiState.memberId) onPick(member.memberId)
                },
                supporting = pointsText(member.points),
                lead = { MemberFace(member.memberId, member.displayName, uiState.people) },
                modifier = Modifier.testTag("points-of-${member.memberId}"),
            )
        }
    }
}
