package com.nothomealone.shoppinglist.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.semantics.Role
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_archive
import com.nothomealone.resources.ic_archive_restore
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_pin
import com.nothomealone.resources.ic_pin_off
import com.nothomealone.resources.ic_share_2
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.shopping_list_delete_list_body
import com.nothomealone.resources.shopping_list_delete_list_cancel
import com.nothomealone.resources.shopping_list_delete_list_confirm
import com.nothomealone.resources.shopping_list_delete_list_title
import com.nothomealone.resources.shopping_list_list_menu_archive
import com.nothomealone.resources.shopping_list_list_menu_delete
import com.nothomealone.resources.shopping_list_list_menu_pin
import com.nothomealone.resources.shopping_list_list_menu_restore
import com.nothomealone.resources.shopping_list_list_menu_share
import com.nothomealone.resources.shopping_list_list_menu_unpin
import com.nothomealone.resources.shopping_list_list_rename
import com.nothomealone.resources.shopping_list_offline_needs_connection
import com.nothomealone.resources.shopping_list_share_list_body
import com.nothomealone.resources.shopping_list_share_list_cancel
import com.nothomealone.resources.shopping_list_share_list_confirm
import com.nothomealone.resources.shopping_list_share_list_title
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.shoppinglist.data.ShoppingPermissions
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/** What a list's actions do: the screen wires them to [ShoppingListsViewModel]; tests pass only those they follow. */
internal class ListActions(
    val onRename: (ShoppingList, String) -> Unit = { _, _ -> },
    val onSetPinned: (ShoppingList, Boolean) -> Unit = { _, _ -> },
    val onShare: (ShoppingList) -> Unit = {},
    val onArchive: (ShoppingList) -> Unit = {},
    val onRestore: (ShoppingList) -> Unit = {},
    val onDelete: (ShoppingList) -> Unit = {},
)

/** A question a list's action asks first, as it can't be undone. */
internal sealed interface ListConfirmation {
    val list: ShoppingList

    data class Share(
        override val list: ShoppingList,
    ) : ListConfirmation

    data class Delete(
        override val list: ShoppingList,
    ) : ListConfirmation
}

/** Which list's actions are open, and the sheets and dialogs they lead to. Made with [rememberListActionsState]. */
@Stable
internal class ListActionsState(
    private val scope: CoroutineScope,
    val actionsSheet: BottomSheetState,
    val renameSheet: BottomSheetState,
) {
    /** The list whose actions the sheet shows, kept after it closes for the rename sheet. */
    var list: ShoppingList? by mutableStateOf(null)
        private set

    var confirming: ListConfirmation? by mutableStateOf(null)

    /** A long-press on [list]'s card. */
    fun open(list: ShoppingList) {
        this.list = list
        scope.launch { actionsSheet.show() }
    }

    fun closeThen(action: () -> Unit) {
        action()
        scope.launch { actionsSheet.hide() }
    }

    fun rename() {
        scope.launch {
            actionsSheet.hide()
            renameSheet.show()
        }
    }
}

@Composable
internal fun rememberListActionsState(): ListActionsState {
    val scope = rememberCoroutineScope()
    val actionsSheet = rememberBottomSheetState()
    val renameSheet = rememberBottomSheetState()
    return remember(scope, actionsSheet, renameSheet) { ListActionsState(scope, actionsSheet, renameSheet) }
}

/** Whether the member may do anything with [list], so its card's long-press opens its actions. */
internal fun hasListActions(
    list: ShoppingList,
    permissions: ShoppingPermissions,
): Boolean =
    if (list.archived) {
        permissions.mayArchiveOrRestore(list) || permissions.mayDeleteList(list)
    } else {
        permissions.mayPin ||
            permissions.mayRename(list) ||
            permissions.mayShare(list) ||
            permissions.mayArchiveOrRestore(list) ||
            permissions.mayDeleteList(list)
    }

/**
 * A list's actions in a bottom sheet (design 6.1), each only when the member may use it: Rename the list,
 * Pin or Unpin, Share with the family (the owner's private list), Archive, and Delete the list; for an
 * archived list, Restore and Delete the list. Each needs a connection: with [needsConnection] each is off
 * and says so. Sharing and deleting ask first in a dialog; renaming opens its own sheet.
 */
@Composable
internal fun ListActionsLayer(
    state: ListActionsState,
    permissions: ShoppingPermissions,
    needsConnection: Boolean,
    actions: ListActions,
) {
    val list = state.list
    BottomSheet(state = state.actionsSheet, onDismiss = {}, title = list?.name) {
        if (list != null) {
            ListActionRows(state = state, list = list, permissions = permissions, enabled = !needsConnection, actions = actions)
        }
    }
    RenameListSheet(
        state = state.renameSheet,
        list = list,
        needsConnection = needsConnection,
        onRename = actions.onRename,
    )
    ListConfirmationDialogs(confirming = state.confirming, onClose = { state.confirming = null }, actions = actions)
}

@Composable
private fun ListActionRows(
    state: ListActionsState,
    list: ShoppingList,
    permissions: ShoppingPermissions,
    enabled: Boolean,
    actions: ListActions,
) {
    val hint = if (enabled) null else stringResource(Res.string.shopping_list_offline_needs_connection)
    Column(modifier = Modifier.fillMaxWidth()) {
        if (!list.archived && permissions.mayRename(list)) {
            SheetActionRow(
                Res.drawable.ic_pencil,
                stringResource(Res.string.shopping_list_list_rename),
                enabled,
                hint,
                onClick = state::rename,
            )
        }
        if (!list.archived && permissions.mayPin) {
            SheetActionRow(
                icon = if (list.pinned) Res.drawable.ic_pin_off else Res.drawable.ic_pin,
                title =
                    stringResource(
                        if (list.pinned) Res.string.shopping_list_list_menu_unpin else Res.string.shopping_list_list_menu_pin,
                    ),
                enabled = enabled,
                hint = hint,
                onClick = { state.closeThen { actions.onSetPinned(list, !list.pinned) } },
            )
        }
        if (!list.archived && permissions.mayShare(list)) {
            SheetActionRow(Res.drawable.ic_share_2, stringResource(Res.string.shopping_list_list_menu_share), enabled, hint) {
                state.closeThen { state.confirming = ListConfirmation.Share(list) }
            }
        }
        if (permissions.mayArchiveOrRestore(list)) {
            if (list.archived) {
                SheetActionRow(Res.drawable.ic_archive_restore, stringResource(Res.string.shopping_list_list_menu_restore), enabled, hint) {
                    state.closeThen { actions.onRestore(list) }
                }
            } else {
                SheetActionRow(Res.drawable.ic_archive, stringResource(Res.string.shopping_list_list_menu_archive), enabled, hint) {
                    state.closeThen { actions.onArchive(list) }
                }
            }
        }
        if (permissions.mayDeleteList(list)) {
            SheetActionRow(
                icon = Res.drawable.ic_trash_2,
                title = stringResource(Res.string.shopping_list_list_menu_delete),
                enabled = enabled,
                hint = hint,
                destructive = true,
                onClick = { state.closeThen { state.confirming = ListConfirmation.Delete(list) } },
            )
        }
    }
}

/** "Share <name> with the family?" and "Delete <name>?", as the web asks them; [onClose] follows either answer. */
@Composable
internal fun ListConfirmationDialogs(
    confirming: ListConfirmation?,
    onClose: () -> Unit,
    actions: ListActions,
) {
    val name = confirming?.list?.name.orEmpty()
    Dialog(
        visible = confirming is ListConfirmation.Share,
        title = stringResource(Res.string.shopping_list_share_list_title, name),
        text = stringResource(Res.string.shopping_list_share_list_body),
        confirm =
            DialogAction(stringResource(Res.string.shopping_list_share_list_confirm)) {
                onClose()
                confirming?.let { actions.onShare(it.list) }
            },
        dismiss = DialogAction(stringResource(Res.string.shopping_list_share_list_cancel), onClose),
    )
    Dialog(
        visible = confirming is ListConfirmation.Delete,
        title = stringResource(Res.string.shopping_list_delete_list_title, name),
        text = stringResource(Res.string.shopping_list_delete_list_body),
        confirm =
            DialogAction(stringResource(Res.string.shopping_list_delete_list_confirm)) {
                onClose()
                confirming?.let { actions.onDelete(it.list) }
            },
        dismiss = DialogAction(stringResource(Res.string.shopping_list_delete_list_cancel), onClose),
        destructive = true,
    )
}

/**
 * A sheet's action row (`.sheet .row`): the icon and the title, padded as the sheet's title is, and a
 * [destructive] one in the danger text colour. While not [enabled] it is off, its [hint] under the title
 * saying why.
 */
@Composable
private fun SheetActionRow(
    icon: DrawableResource,
    title: String,
    enabled: Boolean,
    hint: String?,
    destructive: Boolean = false,
    onClick: () -> Unit,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val tone =
        when {
            !enabled -> colors.disabledForeground
            destructive -> colors.destructiveText
            else -> null
        }
    UnstyledButton(
        onClick = onClick,
        enabled = enabled,
        role = Role.Button,
        interactionSource = interactionSource,
        contentAlignment = Alignment.CenterStart,
        contentPadding = PaddingValues(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space14)
                .nhaFocusRing(interactionSource, RectangleShape)
                .background(if (enabled && pressed) colors.accentPressed else Color.Transparent),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon = icon, contentDescription = null, tint = tone ?: colors.mutedForeground)
            Column {
                Text(text = title, style = NhaTheme.typography.body, color = tone ?: colors.foreground)
                if (!enabled && hint != null) {
                    Text(text = hint, style = NhaTheme.typography.caption, color = colors.subtleForeground)
                }
            }
        }
    }
}
