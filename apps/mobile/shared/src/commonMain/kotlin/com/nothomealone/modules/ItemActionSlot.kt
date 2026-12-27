package com.nothomealone.modules

import androidx.compose.runtime.Composable
import com.nothomealone.links.StoredLink
import com.nothomealone.shell.ShellNavigator
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource

/**
 * An action a module offers on other modules' items, such as chat's "Send to chat"
 * (docs/mobile-app/decisions/0025). The shell routes it to the items' menus
 * ([com.nothomealone.shell.itemactions.rememberItemActions]), so the item's module never names the one
 * offering it.
 */
interface ItemActionSlot {
    /** The menu item's name. */
    val label: StringResource

    /** The menu item's icon. */
    val icon: DrawableResource

    /** The member's permission on the offering module the action needs; below it, the action isn't offered. */
    val needs: ModulePermission

    /** Whether the action takes an item only its owner can open; false hides the action on one. */
    val takesPrivateItems: Boolean get() = false

    /**
     * The action's form over the item's screen, whatever that is, as a
     * [com.nothomealone.ui.components.PanelOverScreen] shows it. It is composed only while it is open: it shows
     * itself when composed and calls [ItemActionSheetHost.onClose] once it is off screen, however it was closed.
     */
    @Composable
    fun Sheet(host: ItemActionSheetHost)
}

/** What the item's module tells an item action about the item it was chosen on. */
data class ActionItem(
    val link: StoredLink,
    /** The item's title, as its own screen shows it. */
    val title: String,
    /** Text the action starts with, such as a repeating event's opened occurrence; the member may change it. */
    val suggestedText: String? = null,
)

/**
 * What an item action's sheet gets from the screen it opened on: the [item], the [navigator], and a
 * snackbar on that screen, which stays after the sheet has closed.
 */
class ItemActionSheetHost(
    val item: ActionItem,
    val navigator: ShellNavigator,
    /** Shows [message] on the item's screen; [onAction], when given with its [actionLabel], runs on a tap of it. */
    val showSnackbar: (message: String, actionLabel: String?, onAction: () -> Unit) -> Unit,
    /** The sheet is off screen: the shell stops composing it. */
    val onClose: () -> Unit,
)
