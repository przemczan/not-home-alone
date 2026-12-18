package com.nothomealone.tasks.rewards.ui

import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.rewards_errors_failed
import com.nothomealone.resources.rewards_errors_forbidden
import com.nothomealone.resources.rewards_points_kinds_approval_undone
import com.nothomealone.resources.rewards_points_kinds_by_hand
import com.nothomealone.resources.rewards_points_kinds_reward_bought
import com.nothomealone.resources.rewards_points_kinds_reward_refunded
import com.nothomealone.resources.rewards_points_kinds_task_approved
import com.nothomealone.resources.rewards_points_toast_added
import com.nothomealone.resources.rewards_points_toast_taken
import com.nothomealone.resources.rewards_rewards_already_decided
import com.nothomealone.resources.rewards_rewards_not_enough_points
import com.nothomealone.resources.rewards_rewards_statuses_given
import com.nothomealone.resources.rewards_rewards_statuses_turned_down
import com.nothomealone.resources.rewards_rewards_statuses_waiting
import com.nothomealone.resources.rewards_rewards_switched_off
import com.nothomealone.resources.rewards_toast_added
import com.nothomealone.resources.rewards_toast_bought
import com.nothomealone.resources.rewards_toast_bought_given
import com.nothomealone.resources.rewards_toast_deleted
import com.nothomealone.resources.rewards_toast_given
import com.nothomealone.resources.rewards_toast_saved
import com.nothomealone.resources.rewards_toast_switched_off
import com.nothomealone.resources.rewards_toast_switched_on
import com.nothomealone.resources.rewards_toast_turned_down
import com.nothomealone.tasks.rewards.data.PointsEntryKind
import com.nothomealone.tasks.rewards.data.PurchaseStatus
import com.nothomealone.text.ResourceText
import io.ktor.http.HttpStatusCode
import org.jetbrains.compose.resources.StringResource
import kotlin.math.absoluteValue

/** The words of [notice]'s snackbar, in the web's: "Ice-cream trip bought. A Parent hands it over soon." */
fun rewardsNoticeText(notice: RewardsNotice): ResourceText {
    fun single(
        resource: StringResource,
        vararg arguments: String,
    ) = ResourceText.Single(resource, arguments.map { ResourceText.Plain(it) })
    return when (notice) {
        is RewardsNotice.Bought -> {
            single(if (notice.waiting) Res.string.rewards_toast_bought else Res.string.rewards_toast_bought_given, notice.reward)
        }

        is RewardsNotice.Given -> {
            single(Res.string.rewards_toast_given, notice.reward)
        }

        is RewardsNotice.TurnedDown -> {
            ResourceText.Plural(
                Res.plurals.rewards_toast_turned_down,
                notice.points,
                listOf(notice.reward, notice.points.toString(), notice.buyer).map { ResourceText.Plain(it) },
            )
        }

        is RewardsNotice.Added -> {
            single(Res.string.rewards_toast_added, notice.reward)
        }

        RewardsNotice.Saved -> {
            single(Res.string.rewards_toast_saved)
        }

        is RewardsNotice.Switched -> {
            single(if (notice.active) Res.string.rewards_toast_switched_on else Res.string.rewards_toast_switched_off, notice.reward)
        }

        is RewardsNotice.Deleted -> {
            single(Res.string.rewards_toast_deleted, notice.reward)
        }

        is RewardsNotice.Adjusted -> {
            val amount = notice.amount.absoluteValue
            ResourceText.Plural(
                if (notice.amount > 0) Res.plurals.rewards_points_toast_added else Res.plurals.rewards_points_toast_taken,
                amount,
                listOf(ResourceText.Plain(amount.toString()), ResourceText.Plain(notice.member)),
            )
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

/** What made a change to the points, as the history names it: "Task approved". */
fun pointsKindText(kind: PointsEntryKind): StringResource =
    when (kind) {
        PointsEntryKind.TaskApproved -> Res.string.rewards_points_kinds_task_approved
        PointsEntryKind.ApprovalUndone -> Res.string.rewards_points_kinds_approval_undone
        PointsEntryKind.ByHand -> Res.string.rewards_points_kinds_by_hand
        PointsEntryKind.RewardBought -> Res.string.rewards_points_kinds_reward_bought
        PointsEntryKind.RewardRefunded -> Res.string.rewards_points_kinds_reward_refunded
    }

/** A purchase's status as its badge says it: "Waiting", "Given", "Turned down". */
fun purchaseStatusText(status: PurchaseStatus): StringResource =
    when (status) {
        PurchaseStatus.Waiting -> Res.string.rewards_rewards_statuses_waiting
        PurchaseStatus.Given -> Res.string.rewards_rewards_statuses_given
        PurchaseStatus.TurnedDown -> Res.string.rewards_rewards_statuses_turned_down
    }

/** [amount] with its sign, "+10" or "-5", as the history shows what each change added or took away. */
fun signedPoints(amount: Int): String = if (amount > 0) "+$amount" else amount.toString()

/** packages/contracts/src/problem.ts. */
private const val NOT_ENOUGH_POINTS_PROBLEM = "/problems/not-enough-points"
private const val REWARD_SWITCHED_OFF_PROBLEM = "/problems/reward-switched-off"
private const val PURCHASE_ALREADY_DECIDED_PROBLEM = "/problems/purchase-already-decided"
private const val FORBIDDEN_PROBLEM = "/problems/forbidden"
