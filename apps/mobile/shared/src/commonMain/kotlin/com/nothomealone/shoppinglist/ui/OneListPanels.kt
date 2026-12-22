package com.nothomealone.shoppinglist.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.nothomealone.shell.itemactions.ItemActions
import com.nothomealone.ui.components.DockPanel

/** Which panel one list and its shopping mode have open, at most one: an item's, the list's, or the dropped changes. */
@Stable
internal class OneListPanels {
    var item: ItemPanel? by mutableStateOf(null)
    var list: ListPanel? by mutableStateOf(null)
    var dropped by mutableStateOf(false)
}

@Composable
internal fun rememberOneListPanels(): OneListPanels = remember { OneListPanels() }

/** The one of [panels] that is open, or null. */
@Composable
internal fun openPanel(
    panels: OneListPanels,
    uiState: ShoppingListUiState,
    actions: ShoppingListActions,
    itemActions: ItemActions?,
): DockPanel? {
    val list = uiState.data?.shown?.list ?: return null
    val item = panels.item
    val listPanel = panels.list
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
