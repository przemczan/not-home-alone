package com.nothomealone.modules

import androidx.navigation.NavGraphBuilder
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
import com.nothomealone.resources.tasks_name
import com.nothomealone.shell.ShellNavigator

/** A module with its real [key] and [tab] but no screens, for tests that only ask where a module goes. */
class TestModule(
    override val key: String,
    override val tab: ModuleTab,
) : ModuleEntry {
    override val rootRoute: Any = "$key-root"

    override fun NavGraphBuilder.graph(navigator: ShellNavigator) = Unit

    override fun toString() = key
}

object TestModules {
    val shopping =
        TestModule(
            ModuleKeys.SHOPPING_LIST,
            ModuleTab(Res.string.mobile_shell_tabs_shopping, Res.drawable.ic_shopping_cart, TabPlace.Bar, order = 1),
        )
    val calendar = TestModule(ModuleKeys.CALENDAR, ModuleTab(Res.string.calendar_name, Res.drawable.ic_calendar, TabPlace.Bar, order = 2))
    val chat = TestModule(ModuleKeys.CHAT, ModuleTab(Res.string.chat_name, Res.drawable.ic_message_circle, TabPlace.Bar, order = 3))
    val tasks = TestModule(ModuleKeys.TASKS, ModuleTab(Res.string.tasks_name, Res.drawable.ic_list_checks, TabPlace.More, order = 1))
    val notes = TestModule(ModuleKeys.NOTES, ModuleTab(Res.string.notes_name, Res.drawable.ic_notebook_pen, TabPlace.More, order = 2))
}
