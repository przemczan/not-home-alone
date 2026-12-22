package com.nothomealone.shoppinglist.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.ShoppingPermissions
import com.nothomealone.shoppinglist.data.ShoppingRepository
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * The family's category order, which every list groups its items to buy by. A member who may change it moves a
 * category to another place; each change is saved at once and shows meanwhile, going back to the saved order if it
 * fails, and says so with Undo.
 */
class CategoryOrderViewModel(
    private val repository: ShoppingRepository,
    offlineState: OfflineState,
) : ViewModel() {
    private val changes = ShoppingChanges(viewModelScope)

    /** The order being saved, shown until the saved one replaces it. */
    private val saving = MutableStateFlow<List<Category>?>(null)

    /** One order is sent at a time, so the last one made is the one that stays. */
    private val sending = Mutex()

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<ShoppingNotice> = changes.notices

    val uiState: StateFlow<CategoryOrderUiState> =
        combine(
            repository.categoryOrder,
            repository.permissions,
            offlineState.offline.map { it != null },
            repository.outboxStatus(),
            saving,
        ) { order, permissions, offline, outbox, saving ->
            CategoryOrderUiState(
                order = if (saving != null && order is LoadState.Content) order.copy(data = saving) else order,
                permissions = permissions,
                offline = offline,
                outbox = outbox,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), CategoryOrderUiState())

    /** Pull to refresh and "Try again". */
    suspend fun refresh() = repository.refreshCategoryOrder()

    /** [moved] was let go with the categories in [order]; the same order sends nothing. */
    fun onReorder(
        order: List<Category>,
        moved: Category,
    ) {
        val state = uiState.value
        val before = state.categories
        if (!state.canChange || order == before) return
        save(order) {
            changes.say(NoticeText.Moved(moved, order.indexOf(moved) + 1), onUndo = { save(before) })
        }
    }

    /** Moves [category] [by] so many places, up when negative; nothing when there is no such place. */
    fun onMove(
        category: Category,
        by: Int,
    ) {
        val current = uiState.value.categories
        val from = current.indexOf(category)
        val to = from + by
        if (from < 0 || to !in current.indices) return
        onReorder(current.toMutableList().apply { add(to, removeAt(from)) }, category)
    }

    private fun save(
        order: List<Category>,
        onSaved: () -> Unit = {},
    ) {
        saving.value = order
        changes.change {
            sending.withLock {
                // A newer order waits to be sent instead.
                if (saving.value !== order) return@withLock
                try {
                    repository.setCategoryOrder(order)
                    onSaved()
                } finally {
                    saving.compareAndSet(order, null)
                }
            }
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class CategoryOrderUiState(
    val order: LoadState<List<Category>> = LoadState.Loading,
    val permissions: ShoppingPermissions = ShoppingPermissions.None,
    /** The phone is offline. */
    val offline: Boolean = false,
    val outbox: OutboxStatus = OutboxStatus(),
) {
    /** The categories in their order; none until it loads. */
    val categories: List<Category> get() = (order as? LoadState.Content)?.data.orEmpty()

    val canChange: Boolean get() = permissions.mayChangeCategoryOrder && !offline
}
