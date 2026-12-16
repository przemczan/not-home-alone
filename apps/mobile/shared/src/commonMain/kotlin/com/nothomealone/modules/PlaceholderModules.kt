package com.nothomealone.modules

import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_name
import com.nothomealone.resources.chat_name
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_list_checks
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_notebook_pen
import com.nothomealone.resources.ic_shopping_cart
import com.nothomealone.resources.mobile_shell_tabs_shopping
import com.nothomealone.resources.notes_name
import com.nothomealone.resources.shopping_list_lists_title
import com.nothomealone.resources.tasks_name
import com.nothomealone.shell.ComingSoonScreen
import com.nothomealone.shell.Placeholder
import com.nothomealone.shell.ShellNavigator
import kotlinx.serialization.Serializable
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.core.module.Module
import org.koin.dsl.bind
import org.koin.dsl.module

/**
 * The modules the app has no screens for yet, one line each (see [ModuleEntry] for how a module's own
 * entry replaces its line).
 */
val placeholderModules: Module =
    module {
        single { ShoppingListComingSoon } bind ModuleEntry::class
        single { CalendarComingSoon } bind ModuleEntry::class
        single { ChatComingSoon } bind ModuleEntry::class
        single { TasksComingSoon } bind ModuleEntry::class
        single { NotesComingSoon } bind ModuleEntry::class
    }

/**
 * A module's stand-in: its tab as the module will have it, and "Coming to the app" as its root, which
 * opens the module's pages on the web, at `/<key>`. Its [title] is the root's top bar title.
 */
abstract class ComingSoonModule(
    final override val key: String,
    final override val tab: ModuleTab,
    final override val rootRoute: Any,
    private val title: StringResource,
) : ModuleEntry,
    Placeholder {
    final override fun NavGraphBuilder.graph(navigator: ShellNavigator) {
        composable(route = rootRoute::class) {
            ComingSoonScreen(
                title = stringResource(title),
                icon = tab.icon,
                webPath = "/$key",
                navigator = navigator,
                tabRoot = true,
            )
        }
    }
}

@Serializable
data object ShoppingListComingSoonRoute

data object ShoppingListComingSoon : ComingSoonModule(
    key = ModuleKeys.SHOPPING_LIST,
    tab = ModuleTab(Res.string.mobile_shell_tabs_shopping, Res.drawable.ic_shopping_cart, TabPlace.Bar, order = 1),
    rootRoute = ShoppingListComingSoonRoute,
    title = Res.string.shopping_list_lists_title,
)

@Serializable
data object CalendarComingSoonRoute

data object CalendarComingSoon : ComingSoonModule(
    key = ModuleKeys.CALENDAR,
    tab = ModuleTab(Res.string.calendar_name, Res.drawable.ic_calendar, TabPlace.Bar, order = 2),
    rootRoute = CalendarComingSoonRoute,
    title = Res.string.calendar_name,
)

@Serializable
data object ChatComingSoonRoute

data object ChatComingSoon : ComingSoonModule(
    key = ModuleKeys.CHAT,
    tab = ModuleTab(Res.string.chat_name, Res.drawable.ic_message_circle, TabPlace.Bar, order = 3),
    rootRoute = ChatComingSoonRoute,
    title = Res.string.chat_name,
)

@Serializable
data object TasksComingSoonRoute

data object TasksComingSoon : ComingSoonModule(
    key = ModuleKeys.TASKS,
    tab = ModuleTab(Res.string.tasks_name, Res.drawable.ic_list_checks, TabPlace.More, order = 1),
    rootRoute = TasksComingSoonRoute,
    title = Res.string.tasks_name,
)

@Serializable
data object NotesComingSoonRoute

data object NotesComingSoon : ComingSoonModule(
    key = ModuleKeys.NOTES,
    tab = ModuleTab(Res.string.notes_name, Res.drawable.ic_notebook_pen, TabPlace.More, order = 2),
    rootRoute = NotesComingSoonRoute,
    title = Res.string.notes_name,
)
