package com.nothomealone.tasks.rewards.ui

import androidx.compose.runtime.Composable
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.rewards_errors_failed
import com.nothomealone.resources.rewards_errors_forbidden
import com.nothomealone.resources.rewards_mobile_said_added
import com.nothomealone.resources.rewards_mobile_said_bought
import com.nothomealone.resources.rewards_mobile_said_bought_given
import com.nothomealone.resources.rewards_mobile_said_deleted
import com.nothomealone.resources.rewards_mobile_said_given
import com.nothomealone.resources.rewards_mobile_said_points_added
import com.nothomealone.resources.rewards_mobile_said_points_back
import com.nothomealone.resources.rewards_mobile_said_points_taken
import com.nothomealone.resources.rewards_mobile_said_saved
import com.nothomealone.resources.rewards_points_kinds_approval_undone
import com.nothomealone.resources.rewards_points_kinds_by_hand
import com.nothomealone.resources.rewards_points_kinds_reward_bought
import com.nothomealone.resources.rewards_points_kinds_reward_refunded
import com.nothomealone.resources.rewards_points_kinds_task_approved
import com.nothomealone.resources.rewards_points_total
import com.nothomealone.resources.rewards_rewards_already_decided
import com.nothomealone.resources.rewards_rewards_not_enough_points
import com.nothomealone.resources.rewards_rewards_statuses_given
import com.nothomealone.resources.rewards_rewards_statuses_turned_down
import com.nothomealone.resources.rewards_rewards_statuses_waiting
import com.nothomealone.resources.rewards_rewards_switched_off
import com.nothomealone.tasks.rewards.data.PointsEntryKind
import com.nothomealone.tasks.rewards.data.PurchaseStatus
import com.nothomealone.text.ResourceText
import com.nothomealone.today.greetingName
import io.ktor.http.HttpStatusCode
import org.jetbrains.compose.resources.PluralStringResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.math.absoluteValue

/** The words of [notice]'s snackbar: "Cinema and popcorn given to Jan". */
fun rewardsNoticeText(notice: RewardsNotice): ResourceText {
    fun single(
        resource: StringResource,
        vararg arguments: String,
    ) = ResourceText.Single(resource, arguments.map { ResourceText.Plain(it) })

    fun counted(
        resource: PluralStringResource,
        count: Int,
        vararg arguments: String,
    ) = ResourceText.Plural(resource, count, arguments.map { ResourceText.Plain(it) })
    return when (notice) {
        is RewardsNotice.Bought -> {
            val text = if (notice.waiting) Res.string.rewards_mobile_said_bought else Res.string.rewards_mobile_said_bought_given
            single(text, notice.reward)
        }

        is RewardsNotice.Given -> {
            single(Res.string.rewards_mobile_said_given, notice.reward, greetingName(notice.buyer))
        }

        is RewardsNotice.TurnedDown -> {
            val points = notice.points
            counted(Res.plurals.rewards_mobile_said_points_back, points, greetingName(notice.buyer), numberText(points))
        }

        is RewardsNotice.Added -> {
            single(Res.string.rewards_mobile_said_added, notice.reward)
        }

        is RewardsNotice.Saved -> {
            single(Res.string.rewards_mobile_said_saved, notice.reward)
        }

        is RewardsNotice.Deleted -> {
            single(Res.string.rewards_mobile_said_deleted, notice.reward)
        }

        is RewardsNotice.PointsChanged -> {
            val points = notice.amount.absoluteValue
            val text =
                if (notice.amount > 0) Res.plurals.rewards_mobile_said_points_added else Res.plurals.rewards_mobile_said_points_taken
            counted(text, points, numberText(points), greetingName(notice.member))
        }

        is RewardsNotice.Failed -> {
            single(rewardsErrorText(notice.cause))
        }
    }
}

/**
 * Why an action on points or rewards failed, as the web's rewardErrorText reads it: not enough points, the reward
 * switched off, the purchase decided already, only a Parent may, "That didn't work", or the server is out of reach.
 */
fun rewardsErrorText(cause: Exception): StringResource {
    val problem = (cause as? ApiProblemException)?.problem ?: return Res.string.common_server_unreachable
    return when {
        problem.type == NOT_ENOUGH_POINTS_PROBLEM -> Res.string.rewards_rewards_not_enough_points
        problem.type == REWARD_SWITCHED_OFF_PROBLEM -> Res.string.rewards_rewards_switched_off
        problem.type == PURCHASE_ALREADY_DECIDED_PROBLEM -> Res.string.rewards_rewards_already_decided
        problem.type == FORBIDDEN_PROBLEM || problem.status == HttpStatusCode.Forbidden.value -> Res.string.rewards_errors_forbidden
        else -> Res.string.rewards_errors_failed
    }
}

/** What made a change to the points, when who did it isn't known: "Task approved". */
fun pointsKindText(kind: PointsEntryKind): StringResource =
    when (kind) {
        PointsEntryKind.TaskApproved -> Res.string.rewards_points_kinds_task_approved
        PointsEntryKind.ApprovalUndone -> Res.string.rewards_points_kinds_approval_undone
        PointsEntryKind.ByHand -> Res.string.rewards_points_kinds_by_hand
        PointsEntryKind.RewardBought -> Res.string.rewards_points_kinds_reward_bought
        PointsEntryKind.RewardRefunded -> Res.string.rewards_points_kinds_reward_refunded
    }

/** A purchase's status as a Child's row says it: "Waiting", "Given", "Turned down". */
fun purchaseStatusText(status: PurchaseStatus): StringResource =
    when (status) {
        PurchaseStatus.Waiting -> Res.string.rewards_rewards_statuses_waiting
        PurchaseStatus.Given -> Res.string.rewards_rewards_statuses_given
        PurchaseStatus.TurnedDown -> Res.string.rewards_rewards_statuses_turned_down
    }

/** [number] with a true minus sign below 0. */
internal fun numberText(number: Int): String = number.toString().replace('-', '\u2212')

/** [amount] with its sign, "+10" or "\u22125", as the history shows what each change added or took away. */
fun signedPoints(amount: Int): String = if (amount > 0) "+$amount" else numberText(amount)

/** "65 points". */
@Composable
internal fun pointsText(points: Int): String = counted(Res.plurals.rewards_points_total, points)

/** [text] in the form for [points], its first argument unless some go [before] it. */
@Composable
internal fun counted(
    text: PluralStringResource,
    points: Int,
    vararg before: String,
): String = pluralStringResource(text, points.absoluteValue, *before, numberText(points))

/** packages/contracts/src/problem.ts. */
private const val NOT_ENOUGH_POINTS_PROBLEM = "/problems/not-enough-points"
private const val REWARD_SWITCHED_OFF_PROBLEM = "/problems/reward-switched-off"
private const val PURCHASE_ALREADY_DECIDED_PROBLEM = "/problems/purchase-already-decided"
private const val FORBIDDEN_PROBLEM = "/problems/forbidden"
