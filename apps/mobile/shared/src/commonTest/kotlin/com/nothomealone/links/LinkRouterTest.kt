package com.nothomealone.links

import androidx.navigation.NavGraphBuilder
import com.nothomealone.admin.BackupsRoute
import com.nothomealone.admin.FamilySettingsRoute
import com.nothomealone.admin.MemberRoute
import com.nothomealone.admin.MembersRoute
import com.nothomealone.admin.ModulesSettingsRoute
import com.nothomealone.admin.UpdatesRoute
import com.nothomealone.modules.CalendarComingSoon
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModuleTab
import com.nothomealone.modules.NotesComingSoon
import com.nothomealone.modules.TabPlace
import com.nothomealone.notes.NoteRoute
import com.nothomealone.notes.NotesModuleEntry
import com.nothomealone.notifications.NotificationsRoute
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_list_checks
import com.nothomealone.resources.tasks_name
import com.nothomealone.settings.SignInMethodsRoute
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.shellLinkScreens
import com.nothomealone.shoppinglist.CategoryOrderRoute
import com.nothomealone.shoppinglist.ShoppingHistoryRoute
import com.nothomealone.shoppinglist.ShoppingListModuleEntry
import com.nothomealone.shoppinglist.ShoppingListRoute
import com.nothomealone.tasks.rewards.PointsHistoryRoute
import com.nothomealone.tasks.rewards.RewardsModuleEntry
import com.nothomealone.tasks.rewards.RewardsRoute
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
        assertEquals(LinkTarget.Screen(TaskRoute("t1"), ModuleKeys.TASKS), router.route("/tasks/t1", allOn))
    }

    /** What a notification's link opens, the module's key with each screen so its root goes under it. */
    @Test
    fun theDeepLinkTable() {
        val router = LinkRouter(listOf(ShoppingListModuleEntry, Tasks, CalendarComingSoon), shellLinkScreens)
        val on = setOf(ModuleKeys.SHOPPING_LIST, ModuleKeys.TASKS, ModuleKeys.CALENDAR)
        val table =
            mapOf(
                "/shopping-list/l1" to LinkTarget.Screen(ShoppingListRoute("l1"), ModuleKeys.SHOPPING_LIST),
                "/shopping-list/history" to LinkTarget.Screen(ShoppingHistoryRoute, ModuleKeys.SHOPPING_LIST),
                "/shopping-list/categories" to LinkTarget.Screen(CategoryOrderRoute, ModuleKeys.SHOPPING_LIST),
                "/shopping-list" to LinkTarget.ModuleRoot(ModuleKeys.SHOPPING_LIST),
                "/tasks/t1" to LinkTarget.Screen(TaskRoute("t1"), ModuleKeys.TASKS),
                "/notifications" to LinkTarget.Screen(NotificationsRoute, moduleKey = null),
                "/account/sign-in-methods" to LinkTarget.Screen(SignInMethodsRoute, moduleKey = null),
                "/account/sign-in-methods/extra" to LinkTarget.Web("/account/sign-in-methods/extra"),
                "/account/profile" to LinkTarget.Web("/account/profile"),
                "/members" to LinkTarget.Screen(MembersRoute, moduleKey = null),
                "/settings/family" to LinkTarget.Screen(FamilySettingsRoute, moduleKey = null),
                "/settings/modules" to LinkTarget.Screen(ModulesSettingsRoute, moduleKey = null),
                "/members/m1" to LinkTarget.Screen(MemberRoute("m1"), moduleKey = null),
                "/members/m1/extra" to LinkTarget.Web("/members/m1/extra"),
                "/settings/backups" to LinkTarget.Screen(BackupsRoute, moduleKey = null),
                "/settings/updates" to LinkTarget.Screen(UpdatesRoute, moduleKey = null),
                "/calendar/events/e1" to LinkTarget.Web("/calendar/events/e1"),
                "/somewhere/else" to LinkTarget.Web("/somewhere/else"),
            )

        table.forEach { (link, target) -> assertEquals(target, router.route(link, on), link) }
        assertEquals(LinkTarget.SwitchedOff(ModuleKeys.SHOPPING_LIST), router.route("/shopping-list/l1", on - ModuleKeys.SHOPPING_LIST))
    }

    @Test
    fun notesOpensANoteOnItsScreenAndAnyOtherNotesPathAtItsRoot() {
        val router = LinkRouter(listOf(NotesModuleEntry))
        val on = setOf(ModuleKeys.NOTES)
        val table =
            mapOf(
                "/notes/n1" to LinkTarget.Screen(NoteRoute("n1"), ModuleKeys.NOTES),
                "/notes" to LinkTarget.ModuleRoot(ModuleKeys.NOTES),
                "/notes/new" to LinkTarget.ModuleRoot(ModuleKeys.NOTES),
                "/notes/n1/history" to LinkTarget.ModuleRoot(ModuleKeys.NOTES),
            )

        table.forEach { (link, target) -> assertEquals(target, router.route(link, on), link) }
        assertEquals(LinkTarget.SwitchedOff(ModuleKeys.NOTES), router.route("/notes/n1", emptySet()))
    }

    @Test
    fun rewardsOpensItsScreensPushedAsItHasNoTab() {
        val router = LinkRouter(listOf(RewardsModuleEntry(), Tasks))
        val on = setOf(ModuleKeys.TASKS, ModuleKeys.REWARDS)
        val table =
            mapOf(
                "/rewards" to LinkTarget.Screen(RewardsRoute, ModuleKeys.REWARDS),
                "/rewards/points" to LinkTarget.Screen(PointsHistoryRoute(), ModuleKeys.REWARDS),
                "/rewards/points/m2" to LinkTarget.Screen(PointsHistoryRoute("m2"), ModuleKeys.REWARDS),
                "/rewards/somewhere" to LinkTarget.Screen(RewardsRoute, ModuleKeys.REWARDS),
                "/tasks/t1" to LinkTarget.Screen(TaskRoute("t1"), ModuleKeys.TASKS),
            )

        table.forEach { (link, target) -> assertEquals(target, router.route(link, on), link) }
    }

    @Test
    fun aSwitchedOffRewardsShowsSwitchedOff() {
        val router = LinkRouter(listOf(RewardsModuleEntry(), Tasks))
        val on = setOf(ModuleKeys.TASKS)

        assertEquals(LinkTarget.SwitchedOff(ModuleKeys.REWARDS), router.route("/rewards", on))
        assertEquals(LinkTarget.SwitchedOff(ModuleKeys.REWARDS), router.route("/rewards/points", on))
        assertEquals(LinkTarget.Screen(RewardsRoute, ModuleKeys.REWARDS), router.route("/rewards", null))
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
        assertEquals(LinkTarget.Screen(TaskRoute("t1"), ModuleKeys.TASKS), router.route("/tasks/t1", null))
    }

    @Test
    fun notificationsHasItsOwnScreen() {
        assertEquals(LinkTarget.Screen(NotificationsRoute, moduleKey = null), router.route("/notifications", allOn))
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
