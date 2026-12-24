package com.nothomealone.admin.modules

import androidx.compose.runtime.Composable
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_name
import com.nothomealone.resources.chat_name
import com.nothomealone.resources.documents_name
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_files
import com.nothomealone.resources.ic_layout_dashboard
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_notebook_pen
import com.nothomealone.resources.ic_shopping_cart
import com.nothomealone.resources.ic_square_check
import com.nothomealone.resources.ic_trophy
import com.nothomealone.resources.location_name
import com.nothomealone.resources.notes_name
import com.nothomealone.resources.rewards_name
import com.nothomealone.resources.shopping_list_name
import com.nothomealone.resources.tasks_name
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** A module's name and icon as the admin screens show it; [name] is null for a module the app doesn't know. */
internal class ModuleLabel(
    val name: StringResource?,
    val icon: DrawableResource,
)

/**
 * The module of [key]'s name and icon, as its tab has them; Rewards, which has no tab, its own. A module the app
 * doesn't know is named by its key, as on the web.
 */
internal fun moduleLabel(key: String): ModuleLabel =
    when (key) {
        ModuleKeys.SHOPPING_LIST -> ModuleLabel(Res.string.shopping_list_name, Res.drawable.ic_shopping_cart)
        ModuleKeys.CALENDAR -> ModuleLabel(Res.string.calendar_name, Res.drawable.ic_calendar)
        ModuleKeys.CHAT -> ModuleLabel(Res.string.chat_name, Res.drawable.ic_message_circle)
        ModuleKeys.TASKS -> ModuleLabel(Res.string.tasks_name, Res.drawable.ic_square_check)
        ModuleKeys.NOTES -> ModuleLabel(Res.string.notes_name, Res.drawable.ic_notebook_pen)
        ModuleKeys.REWARDS -> ModuleLabel(Res.string.rewards_name, Res.drawable.ic_trophy)
        ModuleKeys.LOCATION -> ModuleLabel(Res.string.location_name, Res.drawable.ic_map_pin)
        ModuleKeys.DOCUMENTS -> ModuleLabel(Res.string.documents_name, Res.drawable.ic_files)
        else -> ModuleLabel(null, Res.drawable.ic_layout_dashboard)
    }

@Composable
internal fun moduleName(key: String): String = moduleLabel(key).name?.let { stringResource(it) } ?: key
