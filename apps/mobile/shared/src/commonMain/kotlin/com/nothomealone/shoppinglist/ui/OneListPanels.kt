package com.nothomealone.shoppinglist.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.nothomealone.resources.Res
import com.nothomealone.resources.shopping_list_clear_bought_body
import com.nothomealone.resources.shopping_list_clear_bought_confirm
import com.nothomealone.resources.shopping_list_clear_bought_title
import com.nothomealone.shell.itemactions.ItemActions
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.questionPanel
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** Which panel one list has open, at most one: an item's, the list's, a question before clearing or deleting, or the dropped changes. */
@Stable
internal class OneListPanels {
    var item: ItemPanel? by mutableStateOf(null)
    var list: ListPanel? by mutableStateOf(null)

    /** The bought items the member is asked about clearing, fixed as the question opens: one bought later isn't cleared. */
    var clearing: Set<String>? by mutableStateOf(null)

    /** The picked items the member is asked about deleting. */
    var deleting: Set<String>? by mutableStateOf(null)
    var dropped by mutableStateOf(false)

    fun isOpen(uiState: ShoppingListUiState): Boolean =
        item != null || list != null || clearing != null || deleting != null || (dropped && uiState.outbox.dropped.isNotEmpty())
}

@Composable
internal fun rememberOneListPanels(): OneListPanels = remember { OneListPanels() }

/** The one of [list]'s [panels] that is open, or null. */
@Composable
internal fun openPanel(
    panels: OneListPanels,
    list: ShoppingList,
    uiState: ShoppingListUiState,
    actions: ShoppingListActions,
    itemActions: ItemActions?,
    selection: ItemSelection,
): DockPanel? {
    val item = panels.item
    val listPanel = panels.list
    val clearing = panels.clearing
    val deleting = panels.deleting
    return when {
        item != null -> {
            itemPanel(item, uiState, actions, onClose = { panels.item = null })
        }

        listPanel != null -> {
            listPanel(
                panel = listPanel,
                list = list,
                permissions = uiState.permissions,
                needsConnection = uiState.needsConnection,
                actions = actions.list,
                links = actions.links,
                itemActions = itemActions,
                onPanel = { panels.list = it },
                onSelectItems = selection::start.takeIf { selection.deletable.isNotEmpty() },
                onClearBought = askToClearBought(panels, uiState),
            )
        }

        clearing != null -> {
            clearBoughtPanel(clearing.size, onClear = { actions.onClearBought(clearing) }, onClose = { panels.clearing = null })
        }

        deleting != null -> {
            deleteItemsPanel(
                count = deleting.size,
                onDelete = {
                    selection.end()
                    actions.onDeleteItems(deleting)
                },
                onClose = { panels.deleting = null },
            )
        }

        panels.dropped && uiState.outbox.dropped.isNotEmpty() -> {
            droppedChangesPanel(uiState.outbox.dropped, onDismiss = actions.onDismissDropped, onClose = { panels.dropped = false })
        }

        else -> {
            null
        }
    }
}

/** Opens the question before clearing what shows under Bought; null with nothing there, or while the member can't clear it. */
private fun askToClearBought(
    panels: OneListPanels,
    uiState: ShoppingListUiState,
): (() -> Unit)? {
    val data = uiState.data ?: return null
    val bought = uiState.groups(data).bought.mapTo(mutableSetOf()) { it.item.id }
    return { panels.clearing = bought }.takeIf { bought.isNotEmpty() && uiState.mayChangeItems && !uiState.needsConnection }
}

/** Clearing can't be undone, so it asks first. */
@Composable
private fun clearBoughtPanel(
    count: Int,
    onClear: () -> Unit,
    onClose: () -> Unit,
): DockPanel =
    questionPanel(
        key = "clear-bought",
        title = pluralStringResource(Res.plurals.shopping_list_clear_bought_title, count, count),
        text = stringResource(Res.string.shopping_list_clear_bought_body),
        act = stringResource(Res.string.shopping_list_clear_bought_confirm),
        onAct = {
            onClose()
            onClear()
        },
        onClose = onClose,
    )
