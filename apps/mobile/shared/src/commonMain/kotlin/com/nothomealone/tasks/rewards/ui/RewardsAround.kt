package com.nothomealone.tasks.rewards.ui

import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.states.OfflineState
import com.nothomealone.tasks.data.TaskView
import com.nothomealone.tasks.data.TasksRepository
import com.nothomealone.tasks.rewards.data.RewardsViewer
import com.nothomealone.tasks.rewards.data.pointsToApprove
import com.nothomealone.tasks.ui.familyToday
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onStart
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.time.Clock

/** Who looks at the points and rewards, and when and how. */
data class RewardsAround(
    val viewer: RewardsViewer = RewardsViewer.None,
    /** Whether Rewards is off for the member, as the modules say once loaded. */
    val switchedOff: Boolean = false,
    /** The family's time zone, which dates everything. */
    val zone: TimeZone = TimeZone.UTC,
    /** Null until the clock is read. */
    val today: LocalDate? = null,
    /** The phone is offline: what is loaded can be read, but nothing changed. */
    val offline: Boolean = false,
)

fun rewardsAroundOf(
    viewer: Flow<RewardsViewer>,
    switchedOff: Flow<Boolean>,
    familyZone: Flow<TimeZone>,
    clock: Clock,
    offlineState: OfflineState,
): Flow<RewardsAround> =
    combine(
        viewer,
        switchedOff,
        familyZone,
        familyToday(familyZone, clock),
        offlineState.offline.map { it != null },
        ::RewardsAround,
    )

/** The family beside its points: neither waits for the other, as the screens show without them. */
data class RewardsPeople(
    val members: Map<String, Member> = emptyMap(),
    /** The points of each member's tasks that wait for approval; none for a member with none. */
    val toApprove: Map<String, Int> = emptyMap(),
)

internal fun rewardsPeopleOf(
    membersRepository: MembersRepository,
    tasksRepository: TasksRepository,
): Flow<RewardsPeople> =
    combine(
        membersRepository.members.onStart { emit(LoadState.Loading) },
        tasksRepository.tasks(TaskView.All).onStart { emit(LoadState.Loading) },
    ) { members, tasks ->
        RewardsPeople(
            members = (members as? LoadState.Content)?.data.orEmpty().associateBy(Member::id),
            toApprove = pointsToApprove((tasks as? LoadState.Content)?.data?.tasks.orEmpty()),
        )
    }
