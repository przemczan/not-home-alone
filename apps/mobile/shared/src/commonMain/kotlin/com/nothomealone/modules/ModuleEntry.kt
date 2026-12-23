package com.nothomealone.modules

import androidx.compose.runtime.Composable
import androidx.navigation.NavGraphBuilder
import com.nothomealone.links.AppLink
import com.nothomealone.links.LinkRouter
import com.nothomealone.live.InvalidatesOnLiveEvents
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.FoundSetting
import com.nothomealone.ui.components.SettingRow
import com.nothomealone.ui.components.SnackbarHostState
import kotlinx.coroutines.flow.Flow
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource

/**
 * One of the server's modules in the app (docs/mobile-app/decisions/0009 and 0013). Each module registers
 * its own in Koin, `single { … } bind ModuleEntry::class`, and plugs into the shell without changing it:
 * its tab, its screens, the live events it listens to and what they invalidate, its count, its part of
 * Today and what can be added there, its banner, the action it offers on other modules' items and the picker of places it offers their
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
     * The module's place in the bar or More; null for a module whose root is pushed
     * over the current tab, such as Rewards. More still has a tile for it.
     */
    val tab: ModuleTab?

    /** The module's name, as the 11.13 screen titles it: its tab's label, or its own for a module with no tab. */
    val name: StringResource? get() = tab?.label

    /** The module's icon: its tab's, or its own for a module with no tab. */
    val icon: DrawableResource? get() = tab?.icon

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

    /** The module's part of Today; null for none. */
    val todaySection: TodaySection? get() = null

    /** What can be added to the module from Today's dock; null for nothing. */
    val todayAdding: TodayAdding? get() = null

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
     * The way to write to one member the module offers other modules' screens of a person, such as chat's direct
     * messages; null for none. The shell gives a screen the first one whose module is open to the member with its
     * [MemberMessageSlot.needs].
     */
    val memberMessage: MemberMessageSlot? get() = null

    /**
     * One member on the module's map, for other modules' screens of a person, such as Location's; null for none. The
     * shell gives a screen the first one whose module is open to the member with its [MemberMapSlot.needs].
     */
    val memberMap: MemberMapSlot? get() = null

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
 * it.
 */
data class ModuleTab(
    val label: StringResource,
    val icon: DrawableResource,
    val place: TabPlace,
    val order: Int,
)

/**
 * A module's banner under the tab roots' top bars, such as the shopping list's "Sending 3 changes…"; it
 * draws nothing while the module has nothing to say.
 */
interface ShellBanner {
    @Composable
    fun Content()
}

/**
 * A module's own settings in Settings › Notifications, such as when Tasks reminds: at the top of that module's group,
 * above its notification types, only while the module is on. It gets its state on its own, as through Koin, and
 * tells what went wrong, such as a save that failed, on the screen's [SnackbarHostState].
 */
interface NotificationSettingsSection {
    @Composable
    fun part(snackbar: SnackbarHostState): NotificationSettingsPart
}

/**
 * What another feature adds to Settings › Notifications: its [settings], which the dock finds too, and the [panel] one of
 * them has open in the dock. Its [content] is a row for each setting unless it draws more.
 */
class NotificationSettingsPart(
    val settings: List<FoundSetting> = emptyList(),
    val panel: DockPanel? = null,
    val content: @Composable () -> Unit = {
        settings.forEach { SettingRow(text = it.text, icon = it.icon, supporting = it.value, onClick = it.onOpen) }
    },
)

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
