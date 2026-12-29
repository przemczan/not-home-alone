package com.nothomealone.shell

import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_house
import com.nothomealone.resources.ic_layout_grid
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_shopping_cart
import com.nothomealone.ui.components.DockTab
import kotlinx.coroutines.flow.emptyFlow

/** The shell's tabs with every module on, [selected] being the one the screen is under, and [unreadChats] on Chat. */
internal fun mainTabs(
    selected: String,
    unreadChats: Int = 0,
): MainTabs =
    MainTabs(
        tabs =
            listOf(
                DockTab("Today", Res.drawable.ic_house, selected = selected == "Today") {},
                DockTab("Shopping", Res.drawable.ic_shopping_cart, selected = selected == "Shopping") {},
                DockTab("Calendar", Res.drawable.ic_calendar, selected = selected == "Calendar") {},
                DockTab("Chat", Res.drawable.ic_message_circle, selected = selected == "Chat", count = unreadChats) {},
                DockTab("More", Res.drawable.ic_layout_grid, selected = selected == "More") {},
            ),
        more = null,
        messages = emptyFlow(),
    )

/** No tabs, for tests that only ask what the screen itself does. */
internal val noMainTabs = MainTabs(emptyList(), more = null, messages = emptyFlow())
