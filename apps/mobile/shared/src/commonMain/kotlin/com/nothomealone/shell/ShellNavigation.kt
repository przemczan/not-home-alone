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
import com.nothomealone.admin.AdminScreens
import com.nothomealone.links.LinkRouter
import com.nothomealone.links.LinkTarget
import com.nothomealone.links.PlatformScreen
import com.nothomealone.links.screenAt
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.notifications.NotificationsRoute
import com.nothomealone.notifications.NotificationsScreen
import com.nothomealone.settings.SignInMethodsRoute
import com.nothomealone.settings.signinmethods.ui.SignInMethodsWebPaths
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
    private val linkRouter = LinkRouter(modules, shellLinkScreens)

    /** The module key of each module destination, by destination id, filled as the graph is built. */
    private val moduleOfDestination = mutableMapOf<Int, String>()

    /** The route each pushed screen was opened with, by its back stack entry's id, which [push] compares. */
    private val pushedRoutes = mutableMapOf<String, Any>()

    /** The first screen of Settings, a main screen in More, known as the graph is built. */
    private var settingsRoute: Any? = null

    /** The id of the screen the last change of tabs showed: the tab's root, or the screen it was left on. */
    private var lastTabChangeTo: String? = null

    /** The graph: Today, Notifications, every registered module's and account screen's screens. */
    fun buildGraph(
        accountScreens: List<AccountScreenEntry>,
        debugTools: Boolean,
    ): NavGraph {
        settingsRoute = accountScreens.firstOrNull { it.key == AccountScreenKeys.SETTINGS }?.route
        return navController.createGraph(startDestination = TodayRoute) {
            val navigator = this@ShellNavigation
            composable<TodayRoute> { TodayScreen(navigator) }
            composable<NotificationsRoute> { NotificationsScreen(navigator) }
            composable<SwitchedOffRoute> { entry -> SwitchedOffModuleScreen(entry.toRoute<SwitchedOffRoute>().moduleKey) }
            modules.forEach { addModuleScreens(it) }
            accountScreens.forEach { with(it) { graph(navigator) } }
            if (debugTools) composable<ComponentCatalogue> { ComponentCatalogueScreen() }
        }
    }

    /** The module keys of [stack]'s screens; on Today, those of every module with a section there. */
    fun moduleKeysOf(stack: List<NavBackStackEntry>): Set<String> =
        stack.flatMapTo(mutableSetOf()) { entry ->
            if (entry.destination.hasRoute<TodayRoute>()) keysOnToday else listOfNotNull(moduleOfDestination[entry.destination.id])
        }

    private val keysOnToday: List<String> = modules.filter { it.todaySection != null }.map(ModuleEntry::key)

    /**
     * Whether [screen] is a tab's root, whose dock has the tabs: Today, Settings or the root of a module with a
     * tab. A module with no tab, such as Rewards, is always pushed over a tab, so its root isn't one.
     */
    private fun isTabRoot(screen: NavBackStackEntry): Boolean =
        screen.destination.hasRoute<TodayRoute>() ||
            settingsRoute?.let { screen.destination.hasRoute(it::class) } == true ||
            modules.any { it.tab != null && screen.destination.hasRoute(it.rootRoute::class) }

    /** Whether going forward to [screen] changes tabs, to the tab's root or to where it was left, and isn't a push. */
    fun isTabChange(screen: NavBackStackEntry): Boolean = isTabRoot(screen) || screen.id == lastTabChangeTo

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
        lastTabChangeTo = navController.currentBackStackEntry?.id
    }

    /**
     * Opens [route] over the screen shown, unless that screen is it already, as after a second quick tap. The same screen
     * with other arguments, such as another chat, does open, which `launchSingleTop` would replace instead.
     */
    override fun push(route: Any) {
        if (pushedRoutes[navController.currentBackStackEntry?.id] == route) return
        navController.navigate(route)
        notePushed(route)
    }

    private fun notePushed(route: Any) {
        navController.currentBackStackEntry?.let { pushedRoutes[it.id] = route }
    }

    override fun backTo(route: Any): Boolean = navController.popBackStack(route, inclusive = false)

    override fun replace(route: Any) {
        val current = navController.currentBackStackEntry?.destination?.id ?: return push(route)
        navController.navigate(route) { popUpTo(current) { inclusive = true } }
        notePushed(route)
    }

    override fun back() {
        val stack = screens()
        when {
            stack.size > 1 -> navController.popBackStack()
            stack.firstOrNull()?.destination?.hasRoute<TodayRoute>() == false -> selectTab(TodayRoute)
        }
    }

    /**
     * A module with a tab opens at it, afresh for one that [ModuleEntry.opensAfresh]; one without, reached from another
     * module's screens, has its root pushed.
     */
    override fun openModule(moduleKey: String) {
        val module = modules.firstOrNull { it.key == moduleKey } ?: return
        when {
            module.tab == null -> push(module.rootRoute)
            module.opensAfresh -> openTabAfresh(module.rootRoute)
            else -> selectTab(module.rootRoute)
        }
    }

    /**
     * Shows the tab whose root is [root] as if never opened: its saved back stack goes, and on the tab shown, every
     * screen of it, its root too, so the root's own state starts again. The tab left is saved, as [selectTab] saves it.
     */
    private fun openTabAfresh(root: Any) {
        navController.clearBackStack(root)
        val current = screens().firstOrNull()
        navController.navigate(root) {
            current?.let {
                popUpTo(it.destination.id) {
                    inclusive = true
                    saveState = !it.destination.hasRoute(root::class)
                }
            }
        }
    }

    /** Opens Settings from More, afresh, so nothing typed, opened or pushed there before is left. */
    fun openSettings() {
        settingsRoute?.let(::openTabAfresh)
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

    /**
     * Opens a tapped notification's [link] with its module's root under it (docs/mobile-app/decisions/0013),
     * so back from the item stays inside the app: the module's tab, popped to its root, then the item pushed
     * over it. A module's root opens alone. Anything the app can't show, such as a page on the web, a
     * switched-off module or an unknown link, opens the notifications list over Today instead, where the
     * notification itself is.
     */
    fun openFromNotification(link: String) {
        // A screen of the app's own, the notifications list, goes over Today.
        when (val target = linkRouter.route(link, enabledKeys())) {
            is LinkTarget.Screen -> showOverRoot(target.moduleKey?.let(::rootOf) ?: TodayRoute, target.route)
            is LinkTarget.ModuleRoot -> showModuleRoot(target.moduleKey)
            LinkTarget.Today, is LinkTarget.SwitchedOff, is LinkTarget.Web -> showOverRoot(TodayRoute, NotificationsRoute)
        }
    }

    /** Shows the module of [moduleKey] at its tab root, or its root alone over Today for a module with no tab. */
    private fun showModuleRoot(moduleKey: String) {
        val module = modules.firstOrNull { it.key == moduleKey }
        when {
            module == null -> showRoot(TodayRoute)
            module.tab == null -> showOverRoot(TodayRoute, module.rootRoute)
            else -> showRoot(module.rootRoute)
        }
    }

    /** Shows the tab of [root] at its root, whatever was pushed over it before. */
    private fun showRoot(root: Any) {
        selectTab(root)
        // The tab comes back as it was left, so what was pushed over it goes.
        navController.popBackStack(root, inclusive = false)
    }

    /** Shows [route] alone over the tab of [root]. */
    private fun showOverRoot(
        root: Any,
        route: Any,
    ) {
        showRoot(root)
        push(route)
    }

    /** The tab root of the module of [moduleKey]; null for a module with no tab, whose screens go over Today. */
    private fun rootOf(moduleKey: String): Any? = modules.firstOrNull { it.key == moduleKey && it.tab != null }?.rootRoute

    /** Titled with the module's name. */
    @Composable
    private fun SwitchedOffModuleScreen(moduleKey: String) {
        val label = modules.firstOrNull { it.key == moduleKey }?.name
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

/** The web paths the shell opens on screens of no module: Notifications, Sign-in methods and the admin screens. */
internal val shellLinkScreens: Map<String, PlatformScreen> =
    mapOf(
        "/notifications" to screenAt(NotificationsRoute),
        SignInMethodsWebPaths.SIGN_IN_METHODS to screenAt(SignInMethodsRoute),
    ) + AdminScreens.linkScreens

/** The module-off screen for the module of [moduleKey], which a link led into while it is switched off. */
@Serializable
internal data class SwitchedOffRoute(
    val moduleKey: String,
)

/** The screens of a back stack, without the graphs that hold them. */
internal fun screensOf(stack: List<NavBackStackEntry>): List<NavBackStackEntry> = stack.filter { it.destination !is NavGraph }
