package com.nothomealone.shoppinglist.ui.today

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.shopping_list_today_added
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.ListsScreenData
import com.nothomealone.shoppinglist.data.NewItem
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.shoppinglist.data.ShoppingPermissions
import com.nothomealone.shoppinglist.data.ShoppingRepository
import com.nothomealone.shoppinglist.ui.ITEM_NAME_MAX_LENGTH
import com.nothomealone.shoppinglist.ui.OutboxStatus
import com.nothomealone.shoppinglist.ui.currentLists
import com.nothomealone.shoppinglist.ui.failureText
import com.nothomealone.shoppinglist.ui.outboxStatus
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.components.SnackbarHostState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.getString

private const val STOP_TIMEOUT_MILLIS = 5_000L

/** What Today needs of the shopping list: where an added item goes, and what the outbox holds. */
internal data class ShoppingTodayUiState(
    val lists: LoadState<ListsScreenData> = LoadState.Loading,
    val permissions: ShoppingPermissions = ShoppingPermissions.None,
    /** The phone is offline. */
    val offline: Boolean = false,
    val outbox: OutboxStatus = OutboxStatus(),
) {
    /** The first open list, in the lists screen's order, that the member may add to; null while none is known. */
    val addingTo: ShoppingList?
        get() = (lists as? LoadState.Content)?.let { currentLists(it.data.lists).firstOrNull(permissions::mayChangeItems) }
}

/** The shopping list's part of Today: its status line, and adding an item through the outbox, offline too. */
internal class ShoppingTodayViewModel(
    private val repository: ShoppingRepository,
    offlineState: OfflineState,
) : ViewModel() {
    val uiState: StateFlow<ShoppingTodayUiState> =
        combine(
            repository.lists,
            repository.permissions,
            offlineState.offline.map { it != null },
            repository.outboxStatus(),
        ) { lists, permissions, offline, outbox ->
            ShoppingTodayUiState(lists = lists, permissions = permissions, offline = offline, outbox = outbox)
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), ShoppingTodayUiState())

    /** The new item form's order of categories. */
    val categoryOrder: Flow<LoadState<List<Category>>> = repository.categoryOrder

    /** Adds the typed [text] to [list] as the list's own field does; answers what the snackbar says. Throws for a name too long. */
    suspend fun addTyped(
        list: ShoppingList,
        text: String,
    ): String {
        val name = text.trim()
        require(name.length <= ITEM_NAME_MAX_LENGTH)
        return add(list, NewItem(name))
    }

    /** The new item form's "Add the item". It runs here, as the form is gone before the item is in. */
    fun addFromForm(
        list: ShoppingList,
        item: NewItem,
        snackbar: SnackbarHostState,
    ) {
        viewModelScope.launch {
            val said =
                try {
                    add(list, item)
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (exception: Exception) {
                    getString(failureText(exception))
                }
            snackbar.show(said)
        }
    }

    private suspend fun add(
        list: ShoppingList,
        item: NewItem,
    ): String {
        repository.addItem(list.id, item)
        return getString(Res.string.shopping_list_today_added, item.name, list.name)
    }
}
