package com.nothomealone.tasks.rewards

import kotlinx.serialization.Serializable

/** Rewards, a tab root from the bar or More, and pushed from Tasks or by a `/rewards` link. */
@Serializable
data object RewardsRoute

/** A member's points history, the viewer's own while [memberId] is null; another member's is a Parent's alone. */
@Serializable
data class PointsHistoryRoute(
    val memberId: String? = null,
)
