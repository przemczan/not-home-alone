package com.nothomealone.shoppinglist.ui

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.nothomealone.resources.Res
import com.nothomealone.resources.shopping_list_select_items_added_by_other
import com.nothomealone.resources.shopping_list_select_items_body
import com.nothomealone.resources.shopping_list_select_items_clear
import com.nothomealone.resources.shopping_list_select_items_confirm
import com.nothomealone.resources.shopping_list_select_items_delete
import com.nothomealone.resources.shopping_list_select_items_pick_first
import com.nothomealone.resources.shopping_list_select_items_select_all
import com.nothomealone.resources.shopping_list_select_items_title
import com.nothomealone.shoppinglist.data.ShownItem
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.RowEmphasis
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.largeText
import com.nothomealone.ui.components.questionPanel
import com.nothomealone.ui.theme.NhaSpacing
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/**
 * Picking items of one list to delete together (docs/mobile-app/decisions/0036). Only the [deletable] ones can be
 * picked, so one that someone else deletes meanwhile is no longer counted.
 */
@Stable
internal class ItemSelection {
    private var started by mutableStateOf(false)
    private var pickedIds by mutableStateOf(emptySet<String>())

    /** The ids of the items the member may delete now: none without a connection. */
    var deletable by mutableStateOf(emptySet<String>())

    /** Whether the member is picking; it ends by itself once there is nothing left to pick. */
    val active: Boolean get() = started && deletable.isNotEmpty()

    val picked: Set<String> get() = pickedIds intersect deletable

    val allPicked: Boolean get() = picked.size == deletable.size

    fun start() {
        started = true
    }

    fun end() {
        started = false
        pickedIds = emptySet()
    }

    fun toggle(itemId: String) {
        pickedIds = if (itemId in pickedIds) pickedIds - itemId else pickedIds + itemId
    }

    fun toggleAll() {
        pickedIds = if (allPicked) emptySet() else deletable
    }
}

/**
 * The picking of [uiState]'s items. Back ends it: call this before the screen's dock, whose layers close first.
 */
@Composable
internal fun rememberItemSelection(uiState: ShoppingListUiState): ItemSelection {
    val selection = remember { ItemSelection() }
    selection.deletable = remember(uiState) { uiState.deletableItemIds() }
    LaunchedEffect(selection.active) { if (!selection.active) selection.end() }
    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        isBackEnabled = selection.active,
        onBackCompleted = selection::end,
    )
    return selection
}

private fun ShoppingListUiState.deletableItemIds(): Set<String> {
    val items = data?.shown?.items
    if (items == null || needsConnection) return emptySet()
    return items
        .map { it.item }
        .filter { it.id !in removedItemIds && mayDelete(it) }
        .mapTo(mutableSetOf()) { it.id }
}

/** An item's row while picking: a tap anywhere on it picks it. One the member may not delete says why. */
@Composable
internal fun SelectableItemRow(
    shown: ShownItem,
    selection: ItemSelection,
) {
    val item = shown.item
    val mayPick = item.id in selection.deletable
    ScreenRow(
        title = item.name,
        supporting = if (mayPick) item.note else stringResource(Res.string.shopping_list_select_items_added_by_other),
        value = amountText(item.quantity, item.unit).ifEmpty { null },
        emphasis =
            when {
                !mayPick -> RowEmphasis.Off
                item.bought -> RowEmphasis.Done
                else -> RowEmphasis.Plain
            },
        picked = (item.id in selection.picked).takeIf { mayPick },
        // The room of a check, so the amounts of all rows line up; at large text they stand under the titles.
        trailing = if (mayPick || largeText) null else ({ Spacer(Modifier.size(NhaSpacing.space5)) }),
        // At large text the reason is too long for one line.
        wrap = largeText && !mayPick,
        onClick = { selection.toggle(item.id) }.takeIf { mayPick },
    )
}

/** The dock's row while picking; [onDelete] gets the items to ask about. */
@Composable
internal fun SelectionDockRow(
    selection: ItemSelection,
    onDelete: (Set<String>) -> Unit,
) {
    val picked = selection.picked
    DockButtonRow(
        text =
            if (picked.isEmpty()) {
                stringResource(Res.string.shopping_list_select_items_pick_first)
            } else {
                pluralStringResource(Res.plurals.shopping_list_select_items_delete, picked.size, picked.size)
            },
        onClick = { onDelete(picked) },
        destructive = true,
        enabled = picked.isNotEmpty(),
        choices =
            listOf(
                DockChoice(
                    label =
                        stringResource(
                            if (selection.allPicked) {
                                Res.string.shopping_list_select_items_clear
                            } else {
                                Res.string.shopping_list_select_items_select_all
                            },
                        ),
                    onClick = selection::toggleAll,
                ),
            ),
        onCancel = selection::end,
    )
}

/** Deleting takes things others added off the list, so it asks first. */
@Composable
internal fun deleteItemsPanel(
    count: Int,
    onDelete: () -> Unit,
    onClose: () -> Unit,
): DockPanel =
    questionPanel(
        key = "delete-items",
        title = pluralStringResource(Res.plurals.shopping_list_select_items_title, count, count),
        text = pluralStringResource(Res.plurals.shopping_list_select_items_body, count),
        act = stringResource(Res.string.shopping_list_select_items_confirm),
        onAct = {
            onClose()
            onDelete()
        },
        onClose = onClose,
    )
