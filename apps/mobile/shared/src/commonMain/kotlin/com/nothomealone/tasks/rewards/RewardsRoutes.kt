package com.nothomealone.tasks.rewards

import kotlinx.serialization.Serializable

/** Rewards, pushed from its tile in More, from Tasks or by a `/rewards` link. */
@Serializable
data object RewardsRoute

/** A member's points history, the viewer's own while [memberId] is null; another member's is a Parent's alone. */
@Serializable
data class PointsHistoryRoute(
    val memberId: String? = null,
)
