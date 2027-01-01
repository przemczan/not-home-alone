package com.nothomealone.tasks.rewards.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import com.nothomealone.resources.Res
import com.nothomealone.resources.rewards_mobile_bought_by
import com.nothomealone.resources.rewards_mobile_child_line
import com.nothomealone.resources.rewards_mobile_child_line_back
import com.nothomealone.resources.rewards_mobile_off
import com.nothomealone.resources.rewards_mobile_to_approve
import com.nothomealone.tasks.rewards.data.PointsTotal
import com.nothomealone.tasks.rewards.data.Purchase
import com.nothomealone.tasks.rewards.data.PurchaseStatus
import com.nothomealone.tasks.rewards.data.Reward
import com.nothomealone.tasks.rewards.data.canAfford
import com.nothomealone.text.shortDayAndMonth
import com.nothomealone.text.shortMomentText
import com.nothomealone.today.greetingName
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.RowArrow
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.theme.memberColor
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.stringResource

/** A member beside their name, which says who they are, so screen readers skip it. */
@Composable
internal fun MemberFace(
    memberId: String,
    name: String,
    people: RewardsPeople,
    size: AvatarSize = AvatarSize.Md,
) {
    val member = people.members[memberId]
    Avatar(
        name = name,
        color = memberColor(member?.colour),
        size = size,
        photoUrl = member?.avatarUrl,
        modifier = Modifier.clearAndSetSemantics {},
    )
}

@Composable
internal fun ToHandOverRow(
    purchase: Purchase,
    uiState: RewardsUiState,
    onOpen: () -> Unit,
) {
    val buyer = uiState.buyerOf(purchase)
    val bought = shortMomentText(purchase.boughtAt, uiState.around.zone, uiState.around.today)
    ScreenRow(
        title = purchase.rewardName,
        supporting = stringResource(Res.string.rewards_mobile_bought_by, greetingName(buyer), bought),
        value = pointsText(purchase.points),
        lead = { MemberFace(purchase.memberId, buyer, uiState.people) },
        onClick = onOpen,
        modifier = Modifier.testTag("purchase-${purchase.id}"),
    )
}

/** A member's points and, under their name, how many more wait for approval. */
@Composable
internal fun MemberPointsRow(
    total: PointsTotal,
    people: RewardsPeople,
    onOpen: () -> Unit,
) {
    ScreenRow(
        title = greetingName(total.displayName),
        supporting = people.toApprove[total.memberId]?.let { counted(Res.plurals.rewards_mobile_to_approve, it) },
        value = pointsText(total.points),
        lead = { MemberFace(total.memberId, total.displayName, people) },
        trailing = { RowArrow() },
        onClick = onOpen,
        modifier = Modifier.testTag("rewards-total-${total.memberId}"),
    )
}

/** A reward and its cost; a switched-off one says so, and one a Child can't afford how many more points it needs, with a bar. */
@Composable
internal fun RewardRow(
    reward: Reward,
    uiState: RewardsUiState,
    onOpen: () -> Unit,
    tag: String = "reward",
) {
    val collecting = reward.active && !uiState.managing && !canAfford(uiState.ownTotal, reward.cost)
    ScreenRow(
        title = reward.name,
        supporting =
            when {
                !reward.active -> stringResource(Res.string.rewards_mobile_off)
                collecting -> missingText(uiState.ownTotal, reward)
                else -> reward.description.ifBlank { null }
            },
        value = pointsText(reward.cost),
        lead = { RewardTile(reward.emoji) },
        progress = if (collecting) uiState.ownTotal.toFloat() / reward.cost else null,
        onClick = onOpen,
        modifier = Modifier.testTag("$tag-${reward.id}"),
    )
}

/** What a Child bought, on which day, and where it stands. It opens nothing, so its name shows whole. */
@Composable
internal fun BoughtRow(
    purchase: Purchase,
    around: RewardsAround,
) {
    val day = purchase.boughtAt.toLocalDateTime(around.zone).date
    val back = purchase.status == PurchaseStatus.TurnedDown
    ScreenRow(
        title = purchase.rewardName,
        supporting =
            counted(
                if (back) Res.plurals.rewards_mobile_child_line_back else Res.plurals.rewards_mobile_child_line,
                purchase.points,
                shortDayAndMonth(day, around.today ?: day),
            ),
        value = stringResource(purchaseStatusText(purchase.status)),
        lead = { RewardTile(purchase.rewardEmoji) },
        wrap = true,
        modifier = Modifier.testTag("purchase-${purchase.id}"),
    )
}
