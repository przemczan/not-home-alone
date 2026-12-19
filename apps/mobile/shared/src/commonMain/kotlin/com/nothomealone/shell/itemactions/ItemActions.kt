package com.nothomealone.shell.itemactions

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ItemActionSheetHost
import com.nothomealone.modules.ItemActionSlot
import com.nothomealone.modules.ModuleAccess
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.covers
import com.nothomealone.platform.NetworkMonitor
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_item_actions_needs_connection
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.MenuItem
import com.nothomealone.ui.components.MenuScope
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.SnackbarResult
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject

/**
 * The shell's routing of item actions (docs/mobile-app/decisions/0025): which of the registered modules'
 * [ItemActionSlot]s an item is offered, live as the modules and the member's permissions change, and
 * whether the phone is online to act on one. It names no module.
 */
class ItemActionRouter(
    private val enabledModules: EnabledModules,
    networkMonitor: NetworkMonitor,
) {
    /** Whether the phone has a connection; an action needs one. */
    val online: Flow<Boolean> = networkMonitor.network.map { it != null }.distinctUntilChanged()

    /** The actions offered on an item of the module [itemModule], as [offeredItemActions] says. */
    fun offeredOn(
        itemModule: String,
        private: Boolean,
    ): Flow<List<ItemActionSlot>> =
        enabledModules.access
            .map { access -> offeredItemActions(enabledModules.registered, access, itemModule, private) }
            .distinctUntilChanged()
}

/**
 * The actions the [registered] modules offer on an item of [itemModule], in registration order: each while
 * its module is open to the member ([access]) with the permission it needs, never the item's own module's,
 * and none on a [private] item, which nobody else could open, or while the modules load ([access] null).
 */
fun offeredItemActions(
    registered: List<ModuleEntry>,
    access: Map<String, ModuleAccess>?,
    itemModule: String,
    private: Boolean,
): List<ItemActionSlot> {
    if (private || access == null) return emptyList()
    return registered
        .filter { it.key != itemModule }
        .mapNotNull { entry ->
            val action = entry.itemAction ?: return@mapNotNull null
            val open = access[entry.key] as? ModuleAccess.Open ?: return@mapNotNull null
            action.takeIf { open.permission.covers(it.needs) }
        }
}

/** An item action as the item's menu shows it: a row that opens the action's sheet. */
data class ItemActionMenuItem(
    val label: StringResource,
    val icon: DrawableResource,
    /** Off while the phone is offline, as [supportingText] then says. */
    val enabled: Boolean,
    /** The line under the label, "Needs a connection" while offline; null otherwise. */
    val supportingText: StringResource?,
    val onSelect: () -> Unit,
)

/**
 * The item actions of one item's screen, from [rememberItemActions]: the [menuItems] to add to the item's
 * menu, and the open action's sheet, which the screen draws with [OpenSheet].
 */
@Stable
class ItemActions internal constructor(
    val menuItems: List<ItemActionMenuItem>,
    private val openSheet: @Composable () -> Unit,
) {
    /** The open action's sheet; nothing while none is open. */
    @Composable
    fun OpenSheet() = openSheet()
}

/**
 * [actions]' rows in an item's anchored menu (an [com.nothomealone.ui.components.OverflowMenu]), each saying
 * "Needs a connection" under its label while offline. Picking one calls [onPick], such as closing the menu,
 * then opens its sheet.
 */
@Composable
fun MenuScope.ItemActionMenuItems(
    actions: ItemActions,
    onPick: () -> Unit,
) {
    actions.menuItems.forEach { item ->
        MenuItem(
            text = stringResource(item.label),
            icon = item.icon,
            enabled = item.enabled,
            supportingText = item.supportingText?.let { stringResource(it) },
            onClick = {
                onPick()
                item.onSelect()
            },
        )
    }
}

/**
 * The actions other modules offer on [item], an item of the screen's module (docs/mobile-app/decisions/
 * 0025): none on a [private] item, and each only while its module is open to the member, as
 * [offeredItemActions] says. Offline each is disabled, saying so. The open sheet is kept while its action
 * stops being offered, so what the member typed isn't lost: the sheet says so itself. The sheet's
 * snackbars show on [snackbar], the item's screen's own.
 */
@Composable
fun rememberItemActions(
    item: ActionItem,
    private: Boolean,
    navigator: ShellNavigator,
    snackbar: SnackbarHostState,
    router: ItemActionRouter = koinInject(),
): ItemActions {
    val offeredFlow = remember(router, item.link.module, private) { router.offeredOn(item.link.module, private) }
    val offered by offeredFlow.collectAsStateWithLifecycle(emptyList())
    val online by router.online.collectAsStateWithLifecycle(true)
    var open by remember { mutableStateOf<ItemActionSlot?>(null) }
    val scope = rememberCoroutineScope()
    val menuItems =
        offered.map { action ->
            ItemActionMenuItem(
                label = action.label,
                icon = action.icon,
                enabled = online,
                supportingText = if (online) null else Res.string.common_item_actions_needs_connection,
                onSelect = { open = action },
            )
        }
    return ItemActions(menuItems) {
        val action = open ?: return@ItemActions
        val host =
            remember(action, item, navigator, snackbar) {
                ItemActionSheetHost(
                    item = item,
                    navigator = navigator,
                    showSnackbar = { message, actionLabel, onAction ->
                        scope.launch {
                            if (snackbar.show(message, actionLabel) == SnackbarResult.ActionPerformed) onAction()
                        }
                    },
                    onClose = { open = null },
                )
            }
        action.Sheet(host)
    }
}
