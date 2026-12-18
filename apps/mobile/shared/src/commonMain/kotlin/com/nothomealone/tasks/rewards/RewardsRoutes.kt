package com.nothomealone.tasks.rewards

import kotlinx.serialization.Serializable

/** Design 9.5, Points and rewards, pushed from the trophy on Tasks or opened by a `/rewards` link. */
@Serializable
data object RewardsRoute

/** A member's points history, the viewer's own while [memberId] is null; another member's is a Parent's alone. */
@Serializable
data class PointsHistoryRoute(
    val memberId: String? = null,
)

/** A Parent's list of every reward, to make, edit, switch off or on, and delete them. */
@Serializable
data object ManageRewardsRoute
