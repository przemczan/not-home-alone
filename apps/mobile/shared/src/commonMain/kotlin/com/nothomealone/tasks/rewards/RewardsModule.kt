package com.nothomealone.tasks.rewards

import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import com.nothomealone.auth.AuthRepository
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.AppLink
import com.nothomealone.live.LiveProtocol
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModuleTab
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_trophy
import com.nothomealone.resources.rewards_name
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.tasks.TasksEvents
import com.nothomealone.tasks.rewards.data.ApiRewardsRepository
import com.nothomealone.tasks.rewards.data.RewardsQueries
import com.nothomealone.tasks.rewards.data.RewardsRepository
import com.nothomealone.tasks.rewards.data.RewardsViewer
import com.nothomealone.tasks.rewards.data.rewardsViewerOf
import com.nothomealone.tasks.rewards.ui.PointsHistoryScreen
import com.nothomealone.tasks.rewards.ui.PointsHistoryViewModel
import com.nothomealone.tasks.rewards.ui.RewardsAround
import com.nothomealone.tasks.rewards.ui.RewardsScreen
import com.nothomealone.tasks.rewards.ui.RewardsViewModel
import com.nothomealone.tasks.rewards.ui.rewardsAroundOf
import com.nothomealone.time.familyTimeZone
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.koin.core.module.Module
import org.koin.core.module.dsl.viewModel
import org.koin.core.scope.Scope
import org.koin.dsl.bind
import org.koin.dsl.module

/** Rewards' live event types (packages/contracts/src/rewards/events.ts). */
object RewardsEvents {
    const val POINTS_CHANGED = "rewards.points-changed"
    const val REWARD_CHANGED = "rewards.reward-changed"
    const val PURCHASE_CHANGED = "rewards.purchase-changed"
}

/**
 * Rewards in the shell: a tile of More but no tab, so its root is pushed, from More, from Tasks and by
 * `/rewards` links; its screens; and what each live event loads again. A purchase given or turned down moves the
 * buyer's points too, and approving a task adds points, so both load the totals and histories again.
 */
class RewardsModuleEntry : ModuleEntry {
    override val key: String = ModuleKeys.REWARDS

    override val tab: ModuleTab? = null

    override val name: StringResource = Res.string.rewards_name

    override val icon: DrawableResource = Res.drawable.ic_trophy

    override val rootRoute: Any = RewardsRoute

    override fun NavGraphBuilder.graph(navigator: ShellNavigator) = rewardsGraph(navigator)

    override val invalidations: Map<String, Set<String>> =
        mapOf(
            RewardsEvents.POINTS_CHANGED to setOf(RewardsQueries.TOTALS, RewardsQueries.HISTORY),
            RewardsEvents.REWARD_CHANGED to setOf(RewardsQueries.REWARDS),
            RewardsEvents.PURCHASE_CHANGED to setOf(RewardsQueries.PURCHASES, RewardsQueries.TOTALS, RewardsQueries.HISTORY),
            TasksEvents.TASK_STATUS_CHANGED to setOf(RewardsQueries.TOTALS, RewardsQueries.HISTORY),
            LiveProtocol.MODULE_SWITCHED to setOf(RewardsQueries.ROOT),
            LiveProtocol.PERMISSIONS_CHANGED to setOf(RewardsQueries.ROOT),
        )

    override val liveEvents: Set<String> = invalidations.keys - LiveProtocol.platformEvents.toSet()

    /**
     * `/rewards/points` opens the member's own points history, `/rewards/points/<memberId>` a member's; any other
     * rewards page opens Rewards, pushed, as the module has no tab to open at.
     */
    override fun routeForLink(link: AppLink): Any {
        val segments = link.segmentsAfter(webPath)
        return when {
            segments.firstOrNull() != POINTS_SEGMENT -> RewardsRoute
            segments.size == 2 -> PointsHistoryRoute(memberId = segments[1])
            else -> PointsHistoryRoute()
        }
    }

    private companion object {
        const val POINTS_SEGMENT = "points"
    }
}

/** Adds Rewards' screens to the shell's graph, its root among them. */
fun NavGraphBuilder.rewardsGraph(navigator: ShellNavigator) {
    composable<RewardsRoute> { RewardsScreen(navigator = navigator) }
    composable<PointsHistoryRoute> { entry -> PointsHistoryScreen(route = entry.toRoute(), navigator = navigator) }
}

val rewardsModule: Module =
    module {
        single { RewardsModuleEntry() } bind ModuleEntry::class
        single<RewardsRepository> { ApiRewardsRepository(get(), get()) }
        viewModel { RewardsViewModel(get(), get(), get(), rewardsAround()) }
        // Each history by its route.
        viewModel { params -> PointsHistoryViewModel(params.get(), get(), get(), get(), rewardsAround()) }
    }

/** What both screens look at the rewards with; their dates are the family's. */
internal fun Scope.rewardsAround(): Flow<RewardsAround> =
    rewardsAroundOf(rewardsViewer(), rewardsSwitchedOff(), familyTimeZone(), get(), get())

/** The member's [RewardsViewer]: what they may do while Rewards is on for them. */
internal fun Scope.rewardsViewer(): Flow<RewardsViewer> =
    rewardsViewerOf(
        get<AuthRepository>().session,
        get<EnabledModules>().permissionOnceKnown(ModuleKeys.REWARDS).map { it != null }.distinctUntilChanged(),
    )

/** Whether the modules, once loaded, say Rewards is off for the member: its open screens say so. */
internal fun Scope.rewardsSwitchedOff(): Flow<Boolean> =
    get<EnabledModules>()
        .keys
        .map { state -> (state as? LoadState.Content)?.data?.let { ModuleKeys.REWARDS !in it } ?: false }
        .distinctUntilChanged()
