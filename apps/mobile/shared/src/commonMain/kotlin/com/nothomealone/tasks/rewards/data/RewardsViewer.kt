package com.nothomealone.tasks.rewards.data

import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged

/**
 * Who looks at the points and rewards, as the server's rules read them (docs/rewards/spec.md), as the web's
 * rewards-rules.ts works them out. Null [memberId] means nothing is allowed: signed out, or Rewards off.
 */
data class RewardsViewer(
    val memberId: String?,
    val role: MemberRole?,
) {
    private val isParent: Boolean get() = memberId != null && role == MemberRole.Parent

    /** A Parent sees every member's points and history and adds or takes points away by hand; a Child their own. */
    val mayManagePoints: Boolean get() = isParent

    /** A Parent makes, changes, switches off and deletes rewards, and gives or turns down the purchases waiting. */
    val mayManageRewards: Boolean get() = isParent

    /** Whether [memberId]'s points history is the viewer's to see: their own, or anyone's for a Parent. */
    fun maySeeHistoryOf(memberId: String): Boolean = memberId == this.memberId || isParent

    companion object {
        val None: RewardsViewer = RewardsViewer(memberId = null, role = null)
    }
}

/** The member's [RewardsViewer] from their session, while Rewards is on for them; [RewardsViewer.None] otherwise. */
fun rewardsViewerOf(
    session: Flow<SessionState>,
    rewardsOn: Flow<Boolean>,
): Flow<RewardsViewer> =
    combine(session, rewardsOn) { state, on ->
        val member = (state as? SessionState.SignedIn)?.member
        if (member == null || !on) RewardsViewer.None else RewardsViewer(memberId = member.id, role = member.role)
    }.distinctUntilChanged()
