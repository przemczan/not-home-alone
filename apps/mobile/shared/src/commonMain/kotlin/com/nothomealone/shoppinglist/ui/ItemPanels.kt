package com.nothomealone.shoppinglist.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import com.nothomealone.madethrough.MadeThroughRows
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_file_text
import com.nothomealone.resources.ic_list_ordered
import com.nothomealone.resources.ic_shopping_basket
import com.nothomealone.resources.ic_star
import com.nothomealone.resources.ic_star_off
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.shopping_list_favourites_unstar
import com.nothomealone.resources.shopping_list_item_add
import com.nothomealone.resources.shopping_list_item_category
import com.nothomealone.resources.shopping_list_item_delete
import com.nothomealone.resources.shopping_list_item_new_title
import com.nothomealone.resources.shopping_list_item_panel_add_to_favourites
import com.nothomealone.resources.shopping_list_item_panel_added_by_member
import com.nothomealone.resources.shopping_list_item_panel_delete_offline
import com.nothomealone.resources.shopping_list_item_quantity
import com.nothomealone.resources.shopping_list_item_save
import com.nothomealone.resources.shopping_list_list_unknown_member
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.ShoppingItem
import com.nothomealone.shoppinglist.data.favouriteNamed
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.theme.memberColor
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/** Which of a list's item panels is open. */
internal sealed interface ItemPanel {
    /** [item] as it was when it opened: another member's change meanwhile must not be sent back as this one's. */
    data class Opened(
        val item: ShoppingItem,
    ) : ItemPanel

    /** Holding a row: what can be done with [item] apart from changing its fields. */
    data class Options(
        val item: ShoppingItem,
    ) : ItemPanel

    data object New : ItemPanel
}

/** The open item [panel] of [uiState]'s list. An item someone deleted meanwhile closes it, and the screen says so. */
@Composable
internal fun itemPanel(
    panel: ItemPanel,
    uiState: ShoppingListUiState,
    actions: ShoppingListActions,
    onClose: () -> Unit,
): DockPanel? {
    val item =
        when (panel) {
            is ItemPanel.Opened -> panel.item
            is ItemPanel.Options -> panel.item
            ItemPanel.New -> return newItemPanel(uiState, actions, onClose)
        }
    val gone = uiState.data?.let { data -> data.shown.items.none { it.item.id == item.id } } == true
    LaunchedEffect(gone) {
        if (gone) {
            onClose()
            actions.onItemGone()
        }
    }
    return when {
        gone -> null
        panel is ItemPanel.Options -> itemOptionsPanel(item, uiState, actions, onClose)
        uiState.mayChangeItems -> changeItemPanel(item, uiState, actions, onClose)
        else -> readItemPanel(item, uiState.members, onClose)
    }
}

@Composable
private fun newItemPanel(
    uiState: ShoppingListUiState,
    actions: ShoppingListActions,
    onClose: () -> Unit,
): DockPanel = newItemPanel(uiState.categoryOrder, onAdd = { actions.onAdd(newItemOf(it)) }, onClose = onClose)

/** A new item's form, which starts on its name; its wide button answers through [onAdd] once it closed. */
@Composable
internal fun newItemPanel(
    categoryOrder: List<Category>,
    onAdd: (ItemFields) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val language = quantityLanguage()
    val form = remember { ItemForm(ItemDraft.new(language)) }
    return itemFormPanel(
        key = "item-new",
        title = stringResource(Res.string.shopping_list_item_new_title),
        save = stringResource(Res.string.shopping_list_item_add),
        form = form,
        categoryOrder = categoryOrder,
        onSave = onAdd,
        onClose = onClose,
        focusOnOpen = true,
    )
}

@Composable
private fun changeItemPanel(
    item: ShoppingItem,
    uiState: ShoppingListUiState,
    actions: ShoppingListActions,
    onClose: () -> Unit,
): DockPanel {
    val language = quantityLanguage()
    val form = remember(item) { ItemForm(ItemDraft.of(item, language)) }
    return itemFormPanel(
        key = "item-${item.id}",
        title = item.name,
        save = stringResource(Res.string.shopping_list_item_save),
        form = form,
        categoryOrder = uiState.categoryOrder,
        onSave = { actions.onEdit(item, changesOf(item, it)) },
        onClose = onClose,
    ) {
        AddedBy(item, uiState.members)
        // The form stays open as the name is starred: closing it would lose what was changed.
        ItemOptions(
            item = item,
            uiState = uiState,
            onToggleFavourite = { actions.onToggleFavourite(item.name) },
            onDelete = {
                onClose()
                actions.onDeleteItem(item)
            },
        )
    }
}

/** The [form] with [save] on the wide button, and [after] its fields what else there is. */
@Composable
private fun itemFormPanel(
    key: String,
    title: String,
    save: String,
    form: ItemForm,
    categoryOrder: List<Category>,
    onSave: (ItemFields) -> Unit,
    onClose: () -> Unit,
    focusOnOpen: Boolean = false,
    after: @Composable () -> Unit = {},
): DockPanel {
    fun save() {
        val fields = form.fields ?: return
        onClose()
        onSave(fields)
    }
    return DockPanel(
        key = key,
        title = title,
        onClose = onClose,
        hasUnsavedChanges = form.changed,
        row = { DockButtonRow(text = save, onClick = ::save, enabled = form.fields != null) },
    ) {
        ItemFormFields(form = form, categoryOrder = categoryOrder, onDone = ::save, focusOnOpen = focusOnOpen)
        after()
    }
}

@Composable
private fun itemOptionsPanel(
    item: ShoppingItem,
    uiState: ShoppingListUiState,
    actions: ShoppingListActions,
    onClose: () -> Unit,
): DockPanel =
    DockPanel(key = "item-options", title = item.name, onClose = onClose) {
        PanelTitle(item.name)
        ItemOptions(
            item = item,
            uiState = uiState,
            onToggleFavourite = {
                onClose()
                actions.onToggleFavourite(item.name)
            },
            onDelete = {
                onClose()
                actions.onDeleteItem(item)
            },
        )
    }

/** Stars the item's name and deletes the item, where the member may; without a connection it says why neither is here. */
@Composable
private fun ItemOptions(
    item: ShoppingItem,
    uiState: ShoppingListUiState,
    onToggleFavourite: () -> Unit,
    onDelete: () -> Unit,
) {
    if (uiState.needsConnection) {
        PanelText(stringResource(Res.string.shopping_list_item_panel_delete_offline))
        return
    }
    val favourite = favouriteNamed(uiState.suggestions, item.name) != null
    if (uiState.permissions.mayChangeFavourites) {
        OptionRow(
            text =
                stringResource(
                    if (favourite) Res.string.shopping_list_favourites_unstar else Res.string.shopping_list_item_panel_add_to_favourites,
                ),
            icon = if (favourite) Res.drawable.ic_star_off else Res.drawable.ic_star,
            onClick = onToggleFavourite,
        )
    }
    if (uiState.mayDelete(item)) {
        OptionRow(
            text = stringResource(Res.string.shopping_list_item_delete),
            icon = Res.drawable.ic_trash_2,
            onClick = onDelete,
            destructive = true,
        )
    }
}

/** What a member who may only look, or anyone on an archived list, reads about [item]. */
@Composable
private fun readItemPanel(
    item: ShoppingItem,
    members: List<Member>,
    onClose: () -> Unit,
): DockPanel =
    DockPanel(key = "item-${item.id}", title = item.name, onClose = onClose) {
        PanelTitle(item.name)
        item.note?.let { Fact(Res.drawable.ic_file_text, it) }
        Fact(
            icon = Res.drawable.ic_shopping_basket,
            title = stringResource(Res.string.shopping_list_item_quantity),
            value = amountText(item.quantity, item.unit).ifEmpty { formatQuantity(item.quantity, quantityLanguage()) },
        )
        Fact(
            icon = Res.drawable.ic_list_ordered,
            title = stringResource(Res.string.shopping_list_item_category),
            value = stringResource(categoryName(item.category)),
        )
        AddedBy(item, members)
    }

/** One thing about the item, whole however long, as a note may be. */
@Composable
private fun Fact(
    icon: DrawableResource,
    title: String,
    value: String? = null,
) = ScreenRow(title = title, value = value, lead = { Icon(icon = icon, contentDescription = null) }, wrap = true)

/** Who added the item and when, or through what connection, then what it was last changed through. */
@Composable
private fun AddedBy(
    item: ShoppingItem,
    members: List<Member>,
) {
    if (item.madeThrough.added != null) {
        MadeThroughRows(item.madeThrough, members, addedAt = shoppingDay(item.addedAt))
        return
    }
    val member = members.firstOrNull { it.id == item.addedBy }
    val name = member?.displayName ?: stringResource(Res.string.shopping_list_list_unknown_member)
    ScreenRow(
        title = stringResource(Res.string.shopping_list_item_panel_added_by_member, name),
        supporting = shoppingDay(item.addedAt),
        lead = {
            Avatar(
                name = name,
                color = memberColor(member?.colour),
                size = AvatarSize.Sm,
                photoUrl = member?.avatarUrl,
                modifier = Modifier.clearAndSetSemantics {},
            )
        },
    )
    // No time for the change: the server keeps none for an item.
    MadeThroughRows(item.madeThrough, members)
}
