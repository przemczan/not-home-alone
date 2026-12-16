package com.nothomealone.shoppinglist.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.ShoppingPermissions
import com.nothomealone.shoppinglist.data.ShoppingRepository
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/**
 * The family's category order (design 6.5), which every list groups its items to buy by. A member who may
 * change it drags a category to its place, or moves it up or down one place; each change is saved at once
 * and shows meanwhile, going back to the saved order if it fails.
 */
class CategoryOrderViewModel(
    private val repository: ShoppingRepository,
    offlineState: OfflineState,
) : ViewModel() {
    /** The order being saved, shown until the saved one replaces it. */
    private val saving = MutableStateFlow<List<Category>?>(null)
    private val noticeChannel = Channel<ShoppingNotice>(Channel.BUFFERED)

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<ShoppingNotice> = noticeChannel.receiveAsFlow()

    val uiState: StateFlow<CategoryOrderUiState> =
        combine(
            repository.categoryOrder,
            repository.permissions,
            offlineState.offline.map { it != null },
            saving,
        ) { order, permissions, offline, saving ->
            CategoryOrderUiState(
                order = if (saving != null && order is LoadState.Content) order.copy(data = saving) else order,
                permissions = permissions,
                offline = offline,
                saving = saving != null,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), CategoryOrderUiState())

    /** "Try again". */
    suspend fun refresh() = repository.refreshCategoryOrder()

    /** A drag let go with the categories in [order]; the same order sends nothing. */
    fun onReorder(order: List<Category>) {
        val state = uiState.value
        val current = (state.order as? LoadState.Content)?.data ?: return
        if (!state.canChange || order == current) return
        saving.value = order
        viewModelScope.launch {
            try {
                repository.setCategoryOrder(order)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                noticeChannel.send(ShoppingNotice.Failed(exception))
            } finally {
                saving.value = null
            }
        }
    }

    /** "Move <name> up" ([by] -1) or "down" ([by] 1), one place. */
    fun onMove(
        category: Category,
        by: Int,
    ) {
        val current = (uiState.value.order as? LoadState.Content)?.data ?: return
        val from = current.indexOf(category)
        val to = from + by
        if (from < 0 || to !in current.indices) return
        onReorder(current.toMutableList().apply { add(to, removeAt(from)) })
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class CategoryOrderUiState(
    val order: LoadState<List<Category>> = LoadState.Loading,
    val permissions: ShoppingPermissions = ShoppingPermissions.None,
    /** The phone is offline: reordering is off and says "Needs a connection". */
    val offline: Boolean = false,
    /** A new order is on its way to the server. */
    val saving: Boolean = false,
) {
    val canChange: Boolean get() = permissions.mayChangeCategoryOrder && !offline && !saving
}
