package com.nothomealone.links

import com.nothomealone.modules.ModuleEntry
import com.nothomealone.notifications.NotificationsRoute
import com.nothomealone.shell.Placeholder

/** Where a link takes the member (docs/mobile-app/decisions/0013 and 0017). */
sealed interface LinkTarget {
    /** The Today tab, for `/` and for anything that isn't a path of the app. */
    data object Today : LinkTarget

    /**
     * A screen of the app, pushed over the current tab, so back returns to where the link was. [moduleKey] is
     * the module the screen is of, whose root a notification's tap puts under it; null for a screen of the
     * app's own, such as the notifications list.
     */
    data class Screen(
        val route: Any,
        val moduleKey: String?,
    ) : LinkTarget

    /** A module's root, at its tab. */
    data class ModuleRoot(
        val moduleKey: String,
    ) : LinkTarget

    /** Design 11.13: the module of [moduleKey] is switched off, so nothing of what the link points to shows. */
    data class SwitchedOff(
        val moduleKey: String,
    ) : LinkTarget

    /** A page the app has no screen for, such as an admin's settings, opened on the web at [path]. */
    data class Web(
        val path: String,
    ) : LinkTarget
}

/**
 * Where a web path of a screen of the app's own opens, by the path's segments after it: the screen's route, or
 * null when the app has no screen there, so the link opens on the web.
 */
typealias PlatformScreen = (segmentsAfter: List<String>) -> Any?

/** A screen opened by its path alone, such as `/notifications`. */
fun screenAt(route: Any): PlatformScreen = { segmentsAfter -> route.takeIf { segmentsAfter.isEmpty() } }

/**
 * Turns a web path of the app, such as a notification's link, into where the app opens it: a module's
 * screen when the module is in the app ([ModuleEntry.webPath] and [ModuleEntry.routeForLink]), the 11.13
 * screen when that module is switched off, and the web, in a Custom Tab, for everything else: admin pages
 * and modules the app only has a placeholder for. A page a module moved ([ModuleEntry.movedTo]) opens where it
 * moved to.
 */
class LinkRouter(
    modules: List<ModuleEntry>,
    private val platformScreens: Map<String, PlatformScreen> = mapOf("/notifications" to screenAt(NotificationsRoute)),
) {
    /** The longest path first, so a module under another's path wins. */
    private val modules = modules.sortedByDescending { it.webPath.count { character -> character == '/' } }

    /** [link]'s target; [enabledKeys] are the modules on for the member, null while not known. */
    fun route(
        link: String,
        enabledKeys: Set<String>?,
    ): LinkTarget {
        val parsed = AppLink.parse(link) ?: return LinkTarget.Today
        if (parsed.segments.isEmpty()) return LinkTarget.Today
        platformScreens
            .firstNotNullOfOrNull { (path, screen) ->
                if (parsed.isUnder(path)) screen(parsed.segmentsAfter(path)) else null
            }?.let {
                return LinkTarget.Screen(it, moduleKey = null)
            }
        val module = modules.firstOrNull { parsed.isUnder(it.webPath) } ?: return LinkTarget.Web(link)
        module.movedTo(parsed)?.let { return route(it, enabledKeys) }
        return when {
            enabledKeys != null && module.key !in enabledKeys -> LinkTarget.SwitchedOff(module.key)
            module is Placeholder -> LinkTarget.Web(link)
            else -> module.routeForLink(parsed)?.let { LinkTarget.Screen(it, module.key) } ?: LinkTarget.ModuleRoot(module.key)
        }
    }
}
