package com.nothomealone.shoppinglist.ui

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_archive
import com.nothomealone.resources.ic_archive_restore
import com.nothomealone.resources.ic_history
import com.nothomealone.resources.ic_list_checks
import com.nothomealone.resources.ic_list_ordered
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_pin
import com.nothomealone.resources.ic_pin_off
import com.nothomealone.resources.ic_square_check
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.shopping_list_clear_bought_button
import com.nothomealone.resources.shopping_list_delete_list_title
import com.nothomealone.resources.shopping_list_list_menu_archive
import com.nothomealone.resources.shopping_list_list_menu_delete
import com.nothomealone.resources.shopping_list_list_menu_pin
import com.nothomealone.resources.shopping_list_list_menu_share
import com.nothomealone.resources.shopping_list_list_menu_unpin
import com.nothomealone.resources.shopping_list_list_options_archived_hint
import com.nothomealone.resources.shopping_list_list_options_delete_text
import com.nothomealone.resources.shopping_list_list_options_delete_text_family
import com.nothomealone.resources.shopping_list_list_options_history
import com.nothomealone.resources.shopping_list_list_options_needs_connection
import com.nothomealone.resources.shopping_list_list_options_only_you
import com.nothomealone.resources.shopping_list_list_options_rename
import com.nothomealone.resources.shopping_list_list_options_restore_list
import com.nothomealone.resources.shopping_list_list_options_share_list
import com.nothomealone.resources.shopping_list_list_options_shared_with_family
import com.nothomealone.resources.shopping_list_lists_category_order
import com.nothomealone.resources.shopping_list_new_list_create
import com.nothomealone.resources.shopping_list_new_list_panel_everyone
import com.nothomealone.resources.shopping_list_new_list_panel_name
import com.nothomealone.resources.shopping_list_new_list_panel_only_me
import com.nothomealone.resources.shopping_list_new_list_panel_who_sees
import com.nothomealone.resources.shopping_list_new_list_title
import com.nothomealone.resources.shopping_list_rename_list_save
import com.nothomealone.resources.shopping_list_select_items_button
import com.nothomealone.resources.shopping_list_share_list_body
import com.nothomealone.resources.shopping_list_share_list_title
import com.nothomealone.shell.itemactions.ItemActions
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.shoppinglist.data.ShoppingPermissions
import com.nothomealone.ui.components.ChipGroup
import com.nothomealone.ui.components.ChoiceChip
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DockState
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionTile
import com.nothomealone.ui.components.OptionTiles
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelNameField
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.questionPanel
import org.jetbrains.compose.resources.stringResource

/** The contracts' `LIST_NAME_MAX_LENGTH`. */
internal const val LIST_NAME_MAX_LENGTH = 80

/** Which of one list's panels is open. */
internal enum class ListPanel { Options, Rename, Share, Delete }

/** Where a list's options lead, apart from its other [ListPanel]s. */
internal class ListLinks(
    val onOpenHistory: () -> Unit = {},
    val onOpenCategoryOrder: () -> Unit = {},
)

/**
 * The open one of [list]'s panels, on the lists screen and on the list itself: its options, a new name, and the
 * questions before sharing and deleting it. The options hold only what the member may do, and with
 * [needsConnection] only what works without one, saying so. [itemActions] are those other modules offer on it,
 * [onSelectItems] starts picking its items to delete, and [onClearBought] asks before clearing its bought ones; each is
 * null where there are none.
 */
@Composable
internal fun listPanel(
    panel: ListPanel,
    list: ShoppingList,
    permissions: ShoppingPermissions,
    needsConnection: Boolean,
    actions: ListActions,
    links: ListLinks,
    itemActions: ItemActions?,
    onPanel: (ListPanel?) -> Unit,
    onSelectItems: (() -> Unit)? = null,
    onClearBought: (() -> Unit)? = null,
): DockPanel {
    val close = { onPanel(null) }
    return when (panel) {
        ListPanel.Options -> {
            val options =
                ListOptions(list, permissions, needsConnection, actions, links, itemActions, onPanel, onSelectItems, onClearBought)
            if (list.archived) archivedListOptionsPanel(options) else listOptionsPanel(options)
        }

        ListPanel.Rename -> {
            renamePanel(list, onRename = { actions.onRename(list, it) }, onClose = close)
        }

        ListPanel.Share -> {
            sharePanel(list, onShare = { actions.onShare(list) }, onClose = close)
        }

        ListPanel.Delete -> {
            questionPanel(
                key = "list-delete",
                title = stringResource(Res.string.shopping_list_delete_list_title, list.name),
                text =
                    stringResource(
                        if (list.isPrivate) {
                            Res.string.shopping_list_list_options_delete_text
                        } else {
                            Res.string.shopping_list_list_options_delete_text_family
                        },
                    ),
                act = stringResource(Res.string.shopping_list_list_menu_delete),
                onAct = {
                    close()
                    actions.onDelete(list)
                },
                onClose = close,
            )
        }
    }
}

private class ListOptions(
    val list: ShoppingList,
    val permissions: ShoppingPermissions,
    val needsConnection: Boolean,
    val actions: ListActions,
    val links: ListLinks,
    val itemActions: ItemActions?,
    val onPanel: (ListPanel?) -> Unit,
    val onSelectItems: (() -> Unit)?,
    val onClearBought: (() -> Unit)?,
)

@Composable
private fun listOptionsPanel(options: ListOptions): DockPanel {
    val list = options.list
    val permissions = options.permissions
    val online = !options.needsConnection
    return DockPanel(key = "list-options", title = list.name, onClose = { options.onPanel(null) }) {
        PanelTitle(
            title = list.name,
            supporting =
                stringResource(
                    if (list.isPrivate) {
                        Res.string.shopping_list_list_options_only_you
                    } else {
                        Res.string.shopping_list_list_options_shared_with_family
                    },
                ),
        )
        OptionTiles(
            buildList {
                if (online && permissions.mayRename(list)) {
                    add(
                        OptionTile(
                            label = stringResource(Res.string.shopping_list_list_options_rename),
                            icon = Res.drawable.ic_pencil,
                            onClick = closeThen { options.onPanel(ListPanel.Rename) },
                        ),
                    )
                }
                if (online && permissions.mayPin) {
                    add(
                        OptionTile(
                            label =
                                stringResource(
                                    if (list.pinned) Res.string.shopping_list_list_menu_unpin else Res.string.shopping_list_list_menu_pin,
                                ),
                            icon = if (list.pinned) Res.drawable.ic_pin_off else Res.drawable.ic_pin,
                            onClick = closeThen { options.actions.onSetPinned(list, !list.pinned) },
                        ),
                    )
                }
                add(
                    OptionTile(
                        label = stringResource(Res.string.shopping_list_list_options_history),
                        icon = Res.drawable.ic_history,
                        onClick = closeThen(options.links.onOpenHistory),
                    ),
                )
            },
        )
        if (online && permissions.mayShare(list)) {
            OptionRow(
                text = stringResource(Res.string.shopping_list_list_menu_share),
                icon = Res.drawable.ic_users,
                onClick = closeThen { options.onPanel(ListPanel.Share) },
            )
        }
        ItemActionOptions(options)
        OptionRow(
            text = stringResource(Res.string.shopping_list_lists_category_order),
            icon = Res.drawable.ic_list_ordered,
            onClick = closeThen(options.links.onOpenCategoryOrder),
        )
        options.onSelectItems?.let { onSelect ->
            OptionRow(
                text = stringResource(Res.string.shopping_list_select_items_button),
                icon = Res.drawable.ic_square_check,
                onClick = closeThen(onSelect),
            )
        }
        options.onClearBought?.let { onClear ->
            OptionRow(
                text = stringResource(Res.string.shopping_list_clear_bought_button),
                icon = Res.drawable.ic_list_checks,
                onClick = closeThen(onClear),
            )
        }
        if (online && permissions.mayArchiveOrRestore(list)) {
            OptionRow(
                text = stringResource(Res.string.shopping_list_list_menu_archive),
                icon = Res.drawable.ic_archive,
                onClick = closeThen { options.actions.onArchive(list) },
            )
        }
        DeleteOption(options)
        NeedsConnectionText(options.needsConnection)
    }
}

/** An archived list only comes back, by the wide button, or goes. */
@Composable
private fun archivedListOptionsPanel(options: ListOptions): DockPanel {
    val list = options.list
    val mayRestore = !options.needsConnection && options.permissions.mayArchiveOrRestore(list)
    return DockPanel(
        key = "archived-list-options",
        title = list.name,
        onClose = { options.onPanel(null) },
        row =
            if (mayRestore) {
                { RestoreListRow(onRestore = closeThen { options.actions.onRestore(list) }) }
            } else {
                null
            },
    ) {
        PanelTitle(list.name, supporting = stringResource(Res.string.shopping_list_list_options_archived_hint))
        ItemActionOptions(options)
        DeleteOption(options)
        NeedsConnectionText(options.needsConnection)
    }
}

/** The dock's row of an archived list. */
@Composable
internal fun RestoreListRow(
    onRestore: () -> Unit,
    onOptions: (() -> Unit)? = null,
) {
    DockButtonRow(
        text = stringResource(Res.string.shopping_list_list_options_restore_list),
        icon = Res.drawable.ic_archive_restore,
        onClick = onRestore,
        onOptions = onOptions,
    )
}

@Composable
private fun ItemActionOptions(options: ListOptions) {
    options.itemActions?.menuItems.orEmpty().filter { it.enabled }.forEach { item ->
        OptionRow(text = stringResource(item.label), icon = item.icon, onClick = closeThen(item.onSelect))
    }
}

@Composable
private fun DeleteOption(options: ListOptions) {
    if (options.needsConnection || !options.permissions.mayDeleteList(options.list)) return
    OptionRow(
        text = stringResource(Res.string.shopping_list_list_menu_delete),
        icon = Res.drawable.ic_trash_2,
        onClick = closeThen { options.onPanel(ListPanel.Delete) },
        destructive = true,
    )
}

/** Says why the changes to lists are away while one needs a connection it doesn't have. */
@Composable
internal fun NeedsConnectionText(needsConnection: Boolean) {
    if (needsConnection) PanelText(stringResource(Res.string.shopping_list_list_options_needs_connection))
}

@Composable
private fun renamePanel(
    list: ShoppingList,
    onRename: (String) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val name = rememberTextFieldState(list.name)
    val label = stringResource(Res.string.shopping_list_new_list_panel_name)

    fun save() {
        if (name.text.isBlank()) return
        onClose()
        onRename(name.text.toString())
    }
    return DockPanel(
        key = "list-rename",
        title = label,
        onClose = onClose,
        hasUnsavedChanges = name.text.trim().toString() != list.name,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.shopping_list_rename_list_save),
                onClick = ::save,
                enabled = name.text.isNotBlank(),
            )
        },
    ) {
        PanelLabel(label)
        PanelNameField(state = name, placeholder = label, maxLength = LIST_NAME_MAX_LENGTH, focusOnOpen = true, onDone = ::save)
    }
}

/** Sharing can't be undone, so it asks first, but it deletes nothing, so its button isn't red. */
@Composable
private fun sharePanel(
    list: ShoppingList,
    onShare: () -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.shopping_list_share_list_title, list.name)
    return DockPanel(
        key = "list-share",
        title = title,
        onClose = onClose,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.shopping_list_list_options_share_list),
                icon = Res.drawable.ic_users,
                onClick = closeThen(onShare),
            )
        },
    ) {
        PanelTitle(title)
        PanelText(stringResource(Res.string.shopping_list_share_list_body))
    }
}

/** A new list: its name and who sees it. It opens once made, so it is made only once the panel closed. */
@Composable
internal fun newListPanel(
    onCreate: (name: String, isPrivate: Boolean) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val name: TextFieldState = rememberTextFieldState()
    var isPrivate by rememberSaveable { mutableStateOf(false) }

    fun create(dock: DockState) {
        if (name.text.isBlank()) return
        dock.closeThen { onCreate(name.text.trim().toString(), isPrivate) }
    }
    return DockPanel(
        key = "list-new",
        title = stringResource(Res.string.shopping_list_new_list_title),
        onClose = onClose,
        hasUnsavedChanges = name.text.isNotBlank(),
        row = {
            val dock = LocalDockState.current
            DockButtonRow(
                text = stringResource(Res.string.shopping_list_new_list_create),
                onClick = { create(dock) },
                enabled = name.text.isNotBlank(),
            )
        },
    ) {
        val dock = LocalDockState.current
        PanelNameField(
            state = name,
            placeholder = stringResource(Res.string.shopping_list_new_list_panel_name),
            maxLength = LIST_NAME_MAX_LENGTH,
            focusOnOpen = true,
            onDone = { create(dock) },
        )
        PanelLabel(stringResource(Res.string.shopping_list_new_list_panel_who_sees))
        ChipGroup {
            ChoiceChip(
                text = stringResource(Res.string.shopping_list_new_list_panel_everyone),
                selected = !isPrivate,
                onSelectedChange = { isPrivate = false },
                onlyOne = true,
                icon = Res.drawable.ic_users,
            )
            ChoiceChip(
                text = stringResource(Res.string.shopping_list_new_list_panel_only_me),
                selected = isPrivate,
                onSelectedChange = { isPrivate = true },
                onlyOne = true,
                icon = Res.drawable.ic_lock,
            )
        }
    }
}
