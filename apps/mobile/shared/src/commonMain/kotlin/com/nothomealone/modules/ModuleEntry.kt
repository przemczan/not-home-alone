package com.nothomealone.modules

import androidx.compose.runtime.Composable
import androidx.navigation.NavGraphBuilder
import com.nothomealone.links.AppLink
import com.nothomealone.links.LinkRouter
import com.nothomealone.live.InvalidatesOnLiveEvents
import com.nothomealone.shell.ShellNavigator
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.StateFlow
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource

/**
 * One of the server's modules in the app (docs/mobile-app/decisions/0009 and 0013). Each module registers
 * its own in Koin, `single { … } bind ModuleEntry::class`, and plugs into the shell without changing it:
 * its tab, its screens, the live events it listens to and what they invalidate, its count, its Today
 * card, its banner, the action it offers on other modules' items and the picker of places it offers their
 * forms. The shell shows a module only while it is on with a permission other than none.
 *
 * Until a module has screens in the app, a [ComingSoonModule] stands in for it, registered on its own line
 * in [placeholderModules]. The shell keeps one entry per [key], and an entry that isn't a
 * [com.nothomealone.shell.Placeholder] wins, so a module's Task registers its real entry and deletes its
 * placeholder's line; nothing else in the shell changes. Each placeholder has its own root route, so the
 * real entry brings its own.
 *
 * The shell tells which module a back stack entry belongs to by the destinations [graph] adds, for
 * [ModulesOnBackStack]. A module with a [tab] has its root route only ever as a tab root, never pushed; one
 * without, reached from another module's screens, has its root pushed like any other of its screens.
 */
interface ModuleEntry : InvalidatesOnLiveEvents {
    /** The server's module key, such as `shopping-list` ([ModuleKeys]). */
    val key: String

    /**
     * The module's place in the bar or More; null for a module reached only from another module's screens, such
     * as Rewards from the trophy on Tasks, which has no tab and no row of More.
     */
    val tab: ModuleTab?

    /** The module's name, as the 11.13 screen titles it: its tab's label, or its own for a module with no tab. */
    val name: StringResource? get() = tab?.label

    /** The route of the module's root screen, its tab root or, with no [tab], pushed; [graph] adds it. */
    val rootRoute: Any

    /** Adds the module's screens, its root among them, to the shell's graph. */
    fun NavGraphBuilder.graph(navigator: ShellNavigator)

    /**
     * Whether opening the module from its More row, a Today card or a link to its root starts it afresh at
     * [rootRoute], rather than as it was left, such as Location always on its Map. Inside the module, across rotation
     * and while Android ends the app in the background, it keeps its place as every tab does; its bar tab, when it has
     * one, still restores it.
     */
    val opensAfresh: Boolean get() = false

    /** The live event types the socket subscribes to while one of the module's screens is on a back stack. */
    val liveEvents: Set<String> get() = emptySet()

    /**
     * The count on the module's tab or More row, such as unread messages; null for none. Made once, not in a
     * getter, as the bar collects it again whenever it gets a new flow.
     */
    val unreadCount: Flow<Int>? get() = null

    /** The module's card on Today (design 3.1); null for none. */
    val todayCard: TodayCard? get() = null

    /** The module's banner under every tab root's top bar, after the shell's own; null for none. */
    val banner: ShellBanner? get() = null

    /** The module's own settings at the top of its group in Settings › Notifications; null for none. */
    val notificationSettings: NotificationSettingsSection? get() = null

    /**
     * The action the module offers on other modules' items, such as chat's "Send to chat"; null for none. The
     * shell shows it in their menus only while the module is open to the member with its [ItemActionSlot.needs]
     * (docs/mobile-app/decisions/0025).
     */
    val itemAction: ItemActionSlot? get() = null

    /**
     * The picker of places the module offers other modules' forms, such as Location's family places for a Calendar
     * event's place; null for none. The shell gives a form the first one whose module is open to the member with
     * its [PlacePickerSlot.needs].
     */
    val placePicker: PlacePickerSlot? get() = null

    /**
     * The web path the module's pages are under, `/<key>` by default, as the web app has them. A link under
     * it, such as a notification's, opens in the module ([LinkRouter]); a placeholder's opens on the web.
     */
    val webPath: String get() = "/$key"

    /**
     * The screen that opens [link], a path under [webPath], such as a task's for `/tasks/t1`; it is pushed over
     * the current tab, so back returns to where the link was. Null, the default, opens the module's root at its
     * tab, as for a page the module has no screen of its own for.
     */
    fun routeForLink(link: AppLink): Any? = null

    /**
     * Where [link], a path under [webPath] whose page moved to another path, leads now, as the web redirects it,
     * such as Tasks' old `/tasks/points` to `/rewards/points`; null, the default, for a page still here.
     */
    fun movedTo(link: AppLink): String? = null
}

/** Where a module's destination sits (docs/mobile-app/decisions/0013): a tab of its own, or a row of More. */
enum class TabPlace { Bar, More }

/**
 * A module's destination in the shell: its [label] and [icon], and its place, ordered by [order] within
 * it. [moreSupporting] is its More row's second line for a count, such as "{{count}} due today".
 */
data class ModuleTab(
    val label: StringResource,
    val icon: DrawableResource,
    val place: TabPlace,
    val order: Int,
    val moreSupporting: (@Composable (count: Int) -> String)? = null,
)

/**
 * A module's card on Today. Today draws it only while [hasContent] isn't false, and shows its "Nothing needs your
 * attention" empty state once every card's is.
 */
interface TodayCard {
    /**
     * Whether the card has something to show: true, false once it has loaded nothing for today, null while it is
     * still loading. Kept in the card's ViewModel, the one [Content] draws from, so Today knows without drawing it.
     * A card that couldn't load has something to show: its error, with Try again.
     */
    @Composable
    fun hasContent(): StateFlow<Boolean?>

    @Composable
    fun Content(navigator: ShellNavigator)
}

/**
 * A module's banner under the tab roots' top bars, such as the shopping list's "Sending 3 changes…"; it
 * draws nothing while the module has nothing to say.
 */
interface ShellBanner {
    @Composable
    fun Content()
}

/**
 * A module's own settings in Settings › Notifications (design 5.2), such as the reminder setting of Tasks:
 * drawn at the top of that module's group, above its notification types, only while the module is on.
 * Calendar's reminder defaults will reuse it. It draws its rows the width of the screen, inside the group's
 * hairlines, and ends with no divider of its own; it gets its state on its own, as through Koin.
 */
interface NotificationSettingsSection {
    @Composable
    fun Content()
}

/** The server's module keys the app knows. */
object ModuleKeys {
    const val SHOPPING_LIST = "shopping-list"
    const val CALENDAR = "calendar"
    const val CHAT = "chat"
    const val TASKS = "tasks"
    const val NOTES = "notes"
    const val REWARDS = "rewards"
    const val LOCATION = "location"
}
