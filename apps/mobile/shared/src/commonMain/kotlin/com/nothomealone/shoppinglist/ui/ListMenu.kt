package com.nothomealone.shoppinglist.ui

import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_archive
import com.nothomealone.resources.ic_archive_restore
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_pin
import com.nothomealone.resources.ic_pin_off
import com.nothomealone.resources.ic_share_2
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.shopping_list_list_menu_archive
import com.nothomealone.resources.shopping_list_list_menu_delete
import com.nothomealone.resources.shopping_list_list_menu_pin
import com.nothomealone.resources.shopping_list_list_menu_restore
import com.nothomealone.resources.shopping_list_list_menu_share
import com.nothomealone.resources.shopping_list_list_menu_unpin
import com.nothomealone.resources.shopping_list_list_rename
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.shoppinglist.data.ShoppingPermissions
import com.nothomealone.ui.components.MenuItem
import com.nothomealone.ui.components.MenuScope
import com.nothomealone.ui.components.OverflowMenu
import com.nothomealone.ui.theme.NhaSpacing
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/**
 * One list's overflow (design 6.2), the actions of the lists screen's long-press sheet ([hasListActions]),
 * each only when the member may use it: Rename the list ([onRename] opens its sheet), Pin or Unpin, Share
 * with the family ([onConfirm] asks first), Archive or Restore, and Delete the list (asked first). Each
 * needs a connection: with [needsConnection] each is off, under "Needs a connection".
 */
@Composable
internal fun ListMenu(
    list: ShoppingList,
    permissions: ShoppingPermissions,
    needsConnection: Boolean,
    actions: ListActions,
    onRename: () -> Unit,
    onConfirm: (ListConfirmation) -> Unit,
) {
    var expanded by remember { mutableStateOf(false) }
    OverflowMenu(expanded = expanded, onExpandedChange = { expanded = it }) {
        val enabled = !needsConnection
        // Each item closes the menu first.
        val closing: (() -> Unit) -> () -> Unit = { action ->
            {
                expanded = false
                action()
            }
        }
        if (needsConnection) {
            NeedsConnectionHint(modifier = Modifier.padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2))
        }
        if (!list.archived && permissions.mayRename(list)) {
            ListMenuItem(Res.drawable.ic_pencil, stringResource(Res.string.shopping_list_list_rename), enabled, onClick = closing(onRename))
        }
        if (!list.archived && permissions.mayPin) {
            ListMenuItem(
                icon = if (list.pinned) Res.drawable.ic_pin_off else Res.drawable.ic_pin,
                text =
                    stringResource(
                        if (list.pinned) Res.string.shopping_list_list_menu_unpin else Res.string.shopping_list_list_menu_pin,
                    ),
                enabled = enabled,
                onClick = closing { actions.onSetPinned(list, !list.pinned) },
            )
        }
        if (!list.archived && permissions.mayShare(list)) {
            ListMenuItem(
                Res.drawable.ic_share_2,
                stringResource(Res.string.shopping_list_list_menu_share),
                enabled,
                onClick = closing { onConfirm(ListConfirmation.Share(list)) },
            )
        }
        if (permissions.mayArchiveOrRestore(list)) {
            if (list.archived) {
                ListMenuItem(
                    Res.drawable.ic_archive_restore,
                    stringResource(Res.string.shopping_list_list_menu_restore),
                    enabled,
                    onClick = closing { actions.onRestore(list) },
                )
            } else {
                ListMenuItem(
                    Res.drawable.ic_archive,
                    stringResource(Res.string.shopping_list_list_menu_archive),
                    enabled,
                    onClick = closing { actions.onArchive(list) },
                )
            }
        }
        if (permissions.mayDeleteList(list)) {
            ListMenuItem(
                Res.drawable.ic_trash_2,
                stringResource(Res.string.shopping_list_list_menu_delete),
                enabled,
                destructive = true,
                onClick = closing { onConfirm(ListConfirmation.Delete(list)) },
            )
        }
    }
}

@Composable
private fun MenuScope.ListMenuItem(
    icon: DrawableResource,
    text: String,
    enabled: Boolean,
    destructive: Boolean = false,
    onClick: () -> Unit,
) = MenuItem(text = text, onClick = onClick, icon = icon, destructive = destructive, enabled = enabled)
