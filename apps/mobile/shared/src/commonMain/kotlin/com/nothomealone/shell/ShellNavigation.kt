package com.nothomealone.shell

import androidx.compose.runtime.Composable
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.NavGraph
import androidx.navigation.NavGraphBuilder
import androidx.navigation.NavHostController
import androidx.navigation.compose.composable
import androidx.navigation.createGraph
import androidx.navigation.toRoute
import com.nothomealone.links.LinkRouter
import com.nothomealone.links.LinkTarget
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.notifications.NotificationsRoute
import com.nothomealone.notifications.NotificationsScreen
import com.nothomealone.states.SwitchedOffScreen
import com.nothomealone.today.TodayRoute
import com.nothomealone.today.TodayScreen
import com.nothomealone.ui.catalogue.ComponentCatalogue
import com.nothomealone.ui.catalogue.ComponentCatalogueScreen
import kotlinx.serialization.Serializable
import org.jetbrains.compose.resources.stringResource

/**
 * The shell's navigation on one NavController (docs/mobile-app/decisions/0013). The back stack holds one
 * tab at a time: its root, then the screens pushed over it. Switching tabs pops the current tab whole and
 * saves it under its root, then restores the chosen tab's, so each tab keeps its place, Today's too.
 */
internal class ShellNavigation(
    val navController: NavHostController,
    private val modules: List<ModuleEntry>,
    private val openOnWeb: (path: String) -> Unit,
    /** The keys of the modules on for the member, null until known, which [openLink] reads. */
    private val enabledKeys: () -> Set<String>? = { null },
) : ShellNavigator {
    private val linkRouter = LinkRouter(modules)

    /** The module key of each module destination, by destination id, filled as the graph is built. */
    private val moduleOfDestination = mutableMapOf<Int, String>()

    /** The graph: Today, Notifications, every registered module's and account screen's screens. */
    fun buildGraph(
        accountScreens: List<AccountScreenEntry>,
        debugTools: Boolean,
    ): NavGraph =
        navController.createGraph(startDestination = TodayRoute) {
            val navigator = this@ShellNavigation
            composable<TodayRoute> { TodayScreen(navigator) }
            composable<NotificationsRoute> { NotificationsScreen(navigator) }
            composable<SwitchedOffRoute> { entry -> SwitchedOffModuleScreen(entry.toRoute<SwitchedOffRoute>().moduleKey) }
            modules.forEach { addModuleScreens(it) }
            accountScreens.forEach { with(it) { graph(navigator) } }
            if (debugTools) composable<ComponentCatalogue> { ComponentCatalogueScreen() }
        }

    /** The module keys of [stack]'s screens. */
    fun moduleKeysOf(stack: List<NavBackStackEntry>): Set<String> =
        stack.mapNotNullTo(mutableSetOf()) { moduleOfDestination[it.destination.id] }

    /**
     * Shows the tab whose root is [root] with its back stack as it was left; on the tab shown, pops to its
     * root, as tapping the active tab does.
     */
    fun selectTab(root: Any) {
        val current = screens().firstOrNull()
        if (current != null && current.destination.hasRoute(root::class)) {
            navController.popBackStack(current.destination.id, inclusive = false)
            return
        }
        navController.navigate(root) {
            current?.let {
                popUpTo(it.destination.id) {
                    inclusive = true
                    saveState = true
                }
            }
            launchSingleTop = true
            restoreState = true
        }
    }

    override fun push(route: Any) = navController.navigate(route)

    override fun back() {
        val stack = screens()
        when {
            stack.size > 1 -> navController.popBackStack()
            stack.firstOrNull()?.destination?.hasRoute<TodayRoute>() == false -> selectTab(TodayRoute)
        }
    }

    override fun openModule(moduleKey: String) {
        modules.firstOrNull { it.key == moduleKey }?.let { selectTab(it.rootRoute) }
    }

    override fun openNotifications() = push(NotificationsRoute)

    override fun openLink(path: String) {
        when (val target = linkRouter.route(path, enabledKeys())) {
            LinkTarget.Today -> selectTab(TodayRoute)
            is LinkTarget.Screen -> push(target.route)
            is LinkTarget.ModuleRoot -> openModule(target.moduleKey)
            is LinkTarget.SwitchedOff -> push(SwitchedOffRoute(target.moduleKey))
            is LinkTarget.Web -> openOnWeb(target.path)
        }
    }

    /** Design 11.13, titled with the module's name. */
    @Composable
    private fun SwitchedOffModuleScreen(moduleKey: String) {
        val label = modules.firstOrNull { it.key == moduleKey }?.tab?.label
        SwitchedOffScreen(
            module = label?.let { stringResource(it) } ?: moduleKey,
            onGoToToday = { selectTab(TodayRoute) },
            onBack = ::back,
        )
    }

    private fun screens(): List<NavBackStackEntry> = screensOf(navController.currentBackStack.value)

    /**
     * Adds [entry]'s screens through a graph of their own, to learn which destinations are the module's,
     * then moves them into the shell's graph.
     */
    private fun NavGraphBuilder.addModuleScreens(entry: ModuleEntry) {
        val own = NavGraphBuilder(provider, entry.rootRoute, null, emptyMap())
        with(entry) { own.graph(this@ShellNavigation) }
        val built = own.build()
        built.toList().forEach { destination ->
            built.remove(destination)
            moduleOfDestination[destination.id] = entry.key
            addDestination(destination)
        }
    }
}

/** Design 11.13 for the module of [moduleKey], which a link led into while it is switched off. */
@Serializable
internal data class SwitchedOffRoute(
    val moduleKey: String,
)

/** The screens of a back stack, without the graphs that hold them. */
internal fun screensOf(stack: List<NavBackStackEntry>): List<NavBackStackEntry> = stack.filter { it.destination !is NavGraph }
