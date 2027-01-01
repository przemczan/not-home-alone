package com.nothomealone.tasks.rewards.data

import kotlin.time.Instant

/*
 * Points and rewards as the app works with them (packages/contracts/src/rewards/routes.ts, docs/rewards/spec.md),
 * mapped from the generated API models.
 */

/** A member's points total; it may be below 0. */
data class PointsTotal(
    val memberId: String,
    val displayName: String,
    val points: Int,
)

/** What changed a member's points. */
enum class PointsEntryKind(
    val apiValue: String,
) {
    /** A task's points added on approval. */
    TaskApproved("task-approved"),

    /** Taken back as a done task was undone. */
    ApprovalUndone("approval-undone"),

    /** A Parent's change by hand, with its reason. */
    ByHand("by-hand"),

    /** A reward's cost taken. */
    RewardBought("reward-bought"),

    /** A purchase turned down, its points given back. */
    RewardRefunded("reward-refunded"),
    ;

    companion object {
        fun of(apiValue: String): PointsEntryKind = entries.firstOrNull { it.apiValue == apiValue } ?: ByHand
    }
}

/** A change to a member's points. */
data class PointsEntry(
    val id: String,
    val memberId: String,
    val kind: PointsEntryKind,
    /** Added, or taken away when below 0. */
    val amount: Int,
    /** A change by hand's reason; null for any other kind. */
    val reason: String?,
    /** The task the points were for, while it still exists. */
    val taskId: String?,
    /** The task's title when the points changed, kept once the task is deleted. */
    val taskTitle: String?,
    /** The reward's name when it was bought, for a bought or refunded entry. */
    val rewardName: String?,
    val byMemberId: String,
    val createdAt: Instant,
)

/** A member's points history as loaded so far, newest first. */
data class PointsHistory(
    val entries: List<PointsEntry>,
    /** Whether another page of [POINTS_HISTORY_PAGE_SIZE] entries is there to load. */
    val hasMore: Boolean,
)

/** A reward members buy with their points. */
data class Reward(
    val id: String,
    val name: String,
    /** Empty for none. */
    val description: String,
    val cost: Int,
    /** Whether members may buy it; a switched-off reward shows only to Parents. */
    val active: Boolean,
    /** One of the fixed set, `rewardEmoji`; empty for none. */
    val emoji: String = "",
)

/** A new reward, made active. */
data class NewReward(
    val name: String,
    val description: String,
    val cost: Int,
    /** Empty for none. */
    val emoji: String = "",
)

/** What changes in a reward; a field left null stays as it is. */
data class RewardChanges(
    val name: String? = null,
    val description: String? = null,
    val cost: Int? = null,
    val active: Boolean? = null,
    /** Empty takes it off. */
    val emoji: String? = null,
)

enum class PurchaseStatus(
    val apiValue: String,
) {
    /** A Child's purchase, waiting for a Parent to hand it over. */
    Waiting("waiting"),

    /** Handed over, as a Parent's own purchase is at once. */
    Given("given"),

    /** Turned down, its points given back. */
    TurnedDown("turned-down"),
    ;

    companion object {
        fun of(apiValue: String): PurchaseStatus = entries.firstOrNull { it.apiValue == apiValue } ?: Waiting
    }
}

/** A reward a member bought. */
data class Purchase(
    val id: String,
    /** The reward bought, while it still exists. */
    val rewardId: String?,
    /** The reward's name when it was bought. */
    val rewardName: String,
    /** What it cost when it was bought. */
    val points: Int,
    val memberId: String,
    val status: PurchaseStatus,
    val boughtAt: Instant,
    val decidedBy: String?,
    val decidedAt: Instant?,
    /** The reward's emoji when it was bought; empty for none. */
    val rewardEmoji: String = "",
)

/** packages/contracts/src/rewards/routes.ts: the limits the forms keep to. */
const val POINTS_ADJUSTMENT_MAX = 1000
const val POINTS_REASON_MAX_LENGTH = 200
const val REWARD_NAME_MAX_LENGTH = 80
const val REWARD_DESCRIPTION_MAX_LENGTH = 500
const val REWARD_COST_MAX = 10_000
const val POINTS_HISTORY_PAGE_SIZE = 30
