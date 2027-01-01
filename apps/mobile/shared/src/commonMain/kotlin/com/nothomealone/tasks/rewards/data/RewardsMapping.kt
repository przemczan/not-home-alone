package com.nothomealone.tasks.rewards.data

import com.nothomealone.api.models.AdjustPoints201Response
import com.nothomealone.api.models.BuyReward201Response
import com.nothomealone.api.models.ChangeReward200Response
import com.nothomealone.api.models.ChangeRewardRequest
import com.nothomealone.api.models.CreateReward201Response
import com.nothomealone.api.models.CreateRewardRequest
import com.nothomealone.api.models.GetPointsHistory200ResponseEntriesInner
import com.nothomealone.api.models.GivePurchase200Response
import com.nothomealone.api.models.ListPointsTotals200ResponseTotalsInner
import com.nothomealone.api.models.ListPurchases200ResponsePurchasesInner
import com.nothomealone.api.models.ListRewards200ResponseRewardsInner

/*
 * The generated API models as the app's points and rewards. The routes answer each shape under its own name,
 * though a purchase and a reward are the same wherever they come from.
 */

/** A total without a member, which the contract allows but the server never answers, is left out. */
internal fun ListPointsTotals200ResponseTotalsInner.toPointsTotal(): PointsTotal? =
    memberId?.let { PointsTotal(memberId = it, displayName = displayName, points = points.toInt()) }

internal fun GetPointsHistory200ResponseEntriesInner.toPointsEntry(): PointsEntry =
    PointsEntry(
        id = id,
        memberId = memberId,
        kind = PointsEntryKind.of(kind.value),
        amount = amount.toInt(),
        reason = reason,
        taskId = taskId,
        taskTitle = taskTitle,
        rewardName = rewardName,
        byMemberId = byMemberId,
        createdAt = createdAt,
    )

internal fun AdjustPoints201Response.toPointsEntry(): PointsEntry =
    PointsEntry(
        id = id,
        memberId = memberId,
        kind = PointsEntryKind.of(kind.value),
        amount = amount.toInt(),
        reason = reason,
        taskId = taskId,
        taskTitle = taskTitle,
        rewardName = rewardName,
        byMemberId = byMemberId,
        createdAt = createdAt,
    )

internal fun ListRewards200ResponseRewardsInner.toReward(): Reward = Reward(id, name, description, cost.toInt(), active, emoji.orEmpty())

internal fun CreateReward201Response.toReward(): Reward = Reward(id, name, description, cost.toInt(), active, emoji.orEmpty())

internal fun ChangeReward200Response.toReward(): Reward = Reward(id, name, description, cost.toInt(), active, emoji.orEmpty())

internal fun NewReward.toRequest(): CreateRewardRequest =
    CreateRewardRequest(
        name = name,
        cost = cost,
        description = description.takeIf { it.isNotEmpty() },
        // An older server refuses a field it doesn't know.
        emoji = emoji.takeIf { it.isNotEmpty() },
    )

internal fun RewardChanges.toRequest(): ChangeRewardRequest =
    ChangeRewardRequest(name = name, description = description, cost = cost, active = active, emoji = emoji)

internal fun ListPurchases200ResponsePurchasesInner.toPurchase(): Purchase =
    Purchase(
        id = id,
        rewardId = rewardId,
        rewardName = rewardName,
        points = points.toInt(),
        memberId = memberId,
        status = PurchaseStatus.of(status.value),
        boughtAt = boughtAt,
        decidedBy = decidedBy,
        decidedAt = decidedAt,
        rewardEmoji = rewardEmoji.orEmpty(),
    )

internal fun BuyReward201Response.toPurchase(): Purchase =
    Purchase(
        id = id,
        rewardId = rewardId,
        rewardName = rewardName,
        points = points.toInt(),
        memberId = memberId,
        status = PurchaseStatus.of(status.value),
        boughtAt = boughtAt,
        decidedBy = decidedBy,
        decidedAt = decidedAt,
        rewardEmoji = rewardEmoji.orEmpty(),
    )

internal fun GivePurchase200Response.toPurchase(): Purchase =
    Purchase(
        id = id,
        rewardId = rewardId,
        rewardName = rewardName,
        points = points.toInt(),
        memberId = memberId,
        status = PurchaseStatus.of(status.value),
        boughtAt = boughtAt,
        decidedBy = decidedBy,
        decidedAt = decidedAt,
        rewardEmoji = rewardEmoji.orEmpty(),
    )
