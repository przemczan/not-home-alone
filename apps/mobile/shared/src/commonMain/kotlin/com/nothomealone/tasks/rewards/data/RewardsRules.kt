package com.nothomealone.tasks.rewards.data

import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.waitingForApproval

/*
 * The rules the Rewards screens work out on the phone, as the web's rewards pages do (docs/rewards/spec.md).
 */

/**
 * How many points still wait for a Parent's approval, by the member who gets them: whom the task is given to, or for
 * anyone's task who marked it done (docs/tasks/spec.md). [tasks] is the All view as listed.
 */
fun pointsToApprove(tasks: List<Task>): Map<String, Int> =
    waitingForApproval(tasks)
        .mapNotNull { task -> task.pointsMemberId?.let { it to task.points } }
        .groupBy({ it.first }, { it.second })
        .mapValues { it.value.sum() }
        .filterValues { it > 0 }

/**
 * The purchases a Parent, [memberId], hands over or turns down: the other members' waiting ones. A Parent's own
 * purchase is given at once, so one still listed as waiting isn't theirs to answer.
 */
fun purchasesToAnswer(
    memberId: String?,
    purchases: List<Purchase>,
): List<Purchase> = purchases.filter { it.status == PurchaseStatus.Waiting && it.memberId != memberId }

/** A member can afford a reward while their [total] is at least its [cost]; a total below 0 affords nothing. */
fun canAfford(
    total: Int,
    cost: Int,
): Boolean = total >= cost

/** How many more points a member with [total] needs for a reward of [cost]: "5 more points needed"; 0 once afforded. */
fun pointsMissing(
    total: Int,
    cost: Int,
): Int = (cost - total).coerceAtLeast(0)

/** What is wrong with a reward as typed, each a field's error. */
enum class RewardProblem { NameMissing, CostInvalid }

/**
 * A reward as typed in its form, checked as the server checks it: its name 1 to [REWARD_NAME_MAX_LENGTH]
 * characters once trimmed, its description up to [REWARD_DESCRIPTION_MAX_LENGTH], and its cost a whole number
 * of points from 1 to [REWARD_COST_MAX].
 */
data class RewardDraft(
    val name: String,
    val description: String,
    val cost: String,
    /** One of the fixed set, as picked; empty for none. */
    val emoji: String = "",
) {
    private val trimmedName: String get() = name.trim()
    private val trimmedDescription: String get() = description.trim()
    private val costValue: Int? get() = wholeNumberIn(cost, 1..REWARD_COST_MAX)

    val problems: Set<RewardProblem>
        get() =
            buildSet {
                if (trimmedName.isEmpty() || trimmedName.length > REWARD_NAME_MAX_LENGTH) add(RewardProblem.NameMissing)
                if (costValue == null) add(RewardProblem.CostInvalid)
            }

    /** The new reward, null while [problems] has any or the description is too long. */
    fun toNewReward(): NewReward? {
        val value = costValue ?: return null
        if (problems.isNotEmpty() || trimmedDescription.length > REWARD_DESCRIPTION_MAX_LENGTH) return null
        return NewReward(trimmedName, trimmedDescription, value, emoji)
    }

    /** What changed from [reward], null while the draft can't be saved; empty changes when nothing did. */
    fun changesFrom(reward: Reward): RewardChanges? {
        val saved = toNewReward() ?: return null
        return RewardChanges(
            name = saved.name.takeIf { it != reward.name },
            description = saved.description.takeIf { it != reward.description },
            cost = saved.cost.takeIf { it != reward.cost },
            emoji = saved.emoji.takeIf { it != reward.emoji },
        )
    }

    companion object {
        val Empty: RewardDraft = RewardDraft(name = "", description = "", cost = "")

        fun of(reward: Reward): RewardDraft = RewardDraft(reward.name, reward.description, reward.cost.toString(), reward.emoji)
    }
}

/** Whether a change by hand adds points or takes them away. */
enum class AdjustDirection { Add, TakeAway }

/** What is wrong with a change by hand as typed, each a field's error. */
enum class AdjustProblem { AmountInvalid, ReasonMissing }

/**
 * A Parent's change by hand as typed: the [direction], the [amount] as a whole number from 1 to
 * [POINTS_ADJUSTMENT_MAX], and the [reason], 1 to [POINTS_REASON_MAX_LENGTH] characters once trimmed. The server
 * takes the amount signed, from -[POINTS_ADJUSTMENT_MAX] to [POINTS_ADJUSTMENT_MAX] and never 0.
 */
data class AdjustDraft(
    val direction: AdjustDirection = AdjustDirection.Add,
    val amount: String = "",
    val reason: String = "",
) {
    /** The amount typed, without its sign; null while it isn't a whole number from 1 to [POINTS_ADJUSTMENT_MAX]. */
    val amountValue: Int? get() = wholeNumberIn(amount, 1..POINTS_ADJUSTMENT_MAX)

    /** The amount as the server takes it, below 0 to take points away. */
    val signedAmount: Int? get() = amountValue?.let { if (direction == AdjustDirection.Add) it else -it }

    val trimmedReason: String get() = reason.trim()

    val problems: Set<AdjustProblem>
        get() =
            buildSet {
                if (amountValue == null) add(AdjustProblem.AmountInvalid)
                if (trimmedReason.isEmpty() || trimmedReason.length > POINTS_REASON_MAX_LENGTH) add(AdjustProblem.ReasonMissing)
            }
}

/** [text] as a whole number in [range], digits only, once trimmed; null otherwise. */
private fun wholeNumberIn(
    text: String,
    range: IntRange,
): Int? {
    val trimmed = text.trim()
    if (trimmed.isEmpty() || trimmed.length > MAX_DIGITS || !trimmed.all { it in '0'..'9' }) return null
    return trimmed.toInt().takeIf { it in range }
}

/** More digits than any limit here has, so a long number never overflows. */
private const val MAX_DIGITS = 6
