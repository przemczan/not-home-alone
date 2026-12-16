package com.nothomealone.links

import androidx.navigation.NavGraphBuilder
import com.nothomealone.modules.CalendarComingSoon
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModuleTab
import com.nothomealone.modules.NotesComingSoon
import com.nothomealone.modules.TabPlace
import com.nothomealone.notifications.NotificationsRoute
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_list_checks
import com.nothomealone.resources.tasks_name
import com.nothomealone.shell.ShellNavigator
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class LinkRouterTest {
    private data class TaskRoute(
        val taskId: String,
    )

    /** A module built in the app that opens `/tasks/<id>` on the task's screen and anything else at its root. */
    private object Tasks : ModuleEntry {
        override val key = ModuleKeys.TASKS
        override val tab = ModuleTab(Res.string.tasks_name, Res.drawable.ic_list_checks, TabPlace.More, order = 1)
        override val rootRoute: Any = "tasks-root"

        override fun NavGraphBuilder.graph(navigator: ShellNavigator) = Unit

        override fun routeForLink(link: AppLink): Any? = link.segmentsAfter(webPath).singleOrNull()?.let(::TaskRoute)
    }

    /** A module under another's path, as rewards might be under tasks. */
    private object Rewards : ModuleEntry {
        override val key = "rewards"
        override val tab = Tasks.tab
        override val rootRoute: Any = "rewards-root"
        override val webPath = "/tasks/rewards"

        override fun NavGraphBuilder.graph(navigator: ShellNavigator) = Unit
    }

    private val router = LinkRouter(listOf(Tasks, Rewards, CalendarComingSoon, NotesComingSoon))
    private val allOn = setOf(ModuleKeys.TASKS, "rewards", ModuleKeys.CALENDAR, ModuleKeys.NOTES)

    @Test
    fun aModuleBuiltInTheAppOpensTheScreenItRoutesTo() {
        assertEquals(LinkTarget.Screen(TaskRoute("t1")), router.route("/tasks/t1", allOn))
    }

    @Test
    fun aPathTheModuleDoesNotRouteOpensItsRoot() {
        assertEquals(LinkTarget.ModuleRoot(ModuleKeys.TASKS), router.route("/tasks", allOn))
        assertEquals(LinkTarget.ModuleRoot(ModuleKeys.TASKS), router.route("/tasks/t1/history", allOn))
    }

    @Test
    fun theModuleWithTheLongestPathWins() {
        assertEquals(LinkTarget.ModuleRoot("rewards"), router.route("/tasks/rewards/points", allOn))
    }

    @Test
    fun aPlaceholderModuleOpensOnTheWeb() {
        assertEquals(LinkTarget.Web("/calendar/events/e1?at=2026-12-15"), router.route("/calendar/events/e1?at=2026-12-15", allOn))
    }

    @Test
    fun aSwitchedOffModuleShowsSwitchedOffPlaceholdersToo() {
        val on = allOn - ModuleKeys.TASKS - ModuleKeys.NOTES

        assertEquals(LinkTarget.SwitchedOff(ModuleKeys.TASKS), router.route("/tasks/t1", on))
        assertEquals(LinkTarget.SwitchedOff(ModuleKeys.NOTES), router.route("/notes/n1", on))
    }

    @Test
    fun whileTheModulesAreUnknownALinkOpensAsIfOn() {
        assertEquals(LinkTarget.Screen(TaskRoute("t1")), router.route("/tasks/t1", null))
    }

    @Test
    fun notificationsHasItsOwnScreen() {
        assertEquals(LinkTarget.Screen(NotificationsRoute), router.route("/notifications", allOn))
    }

    @Test
    fun adminPagesAndUnknownPathsOpenOnTheWeb() {
        assertEquals(LinkTarget.Web("/settings/backups"), router.route("/settings/backups", allOn))
        assertEquals(LinkTarget.Web("/members/m1"), router.route("/members/m1", allOn))
        assertEquals(LinkTarget.Web("/notifications/old"), router.route("/notifications/old", allOn))
    }

    @Test
    fun theRootAndAnythingNotAnAppPathGoToToday() {
        assertEquals(LinkTarget.Today, router.route("/", allOn))
        assertEquals(LinkTarget.Today, router.route("https://evil.example/tasks/t1", allOn))
        assertEquals(LinkTarget.Today, router.route("//evil.example/tasks", allOn))
        assertEquals(LinkTarget.Today, router.route("", allOn))
    }

    @Test
    fun aLinkIsReadWithItsDecodedSegmentsAndQuery() {
        val link = AppLink.parse("/chat/room%201?at=2026-12-15&x=1#top")

        assertEquals(listOf("chat", "room 1"), link?.segments)
        assertEquals(mapOf("at" to "2026-12-15", "x" to "1"), link?.query)
        assertEquals(listOf("room 1"), link?.segmentsAfter("/chat"))
        assertNull(AppLink.parse("tasks/t1"))
    }
}
