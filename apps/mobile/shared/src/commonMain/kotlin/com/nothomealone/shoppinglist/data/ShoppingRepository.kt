package com.nothomealone.shoppinglist.data

import com.nothomealone.api.apis.DefaultApi
import com.nothomealone.api.models.ChangeShoppingCategoryOrderRequest
import com.nothomealone.api.models.ClearBoughtShoppingItemsRequest
import com.nothomealone.api.models.CreateShoppingListRequest
import com.nothomealone.api.models.GetShoppingCategoryOrder200Response
import com.nothomealone.api.models.GetShoppingSuggestions200Response
import com.nothomealone.api.models.RenameShoppingListRequest
import com.nothomealone.api.models.StarShoppingFavouriteRequest
import com.nothomealone.auth.SessionState
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.api.isNotFound
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.data.cache.mapContent
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.shoppinglist.offline.OfflineCopyDao
import com.nothomealone.shoppinglist.offline.OfflineValueEntity
import com.nothomealone.shoppinglist.offline.OfflineValues
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.launch
import kotlin.time.Clock
import kotlin.time.Duration.Companion.days

/**
 * The shopping list (live-updates 0007). Reads load online first through the QueryCache and are
 * kept on the phone as they load: the lists screen, each list opened and every pinned list, the category
 * order and the suggestions. Offline, or with the server unreachable, they come from that copy, marked
 * [ListsScreenData.fromOfflineCopy]. Changes to items go through the [Outbox], online or not, and show at
 * once; every other change needs a connection, goes only once the outbox is sent, and fails with
 * [NeedsConnectionException] offline.
 */
interface ShoppingRepository {
    /** The family's lists the member sees, archived ones too, oldest first, as the server orders them. */
    val lists: Flow<LoadState<ListsScreenData>>

    /** One list with its items, the member's changes not yet loaded back on top ([shownList]). */
    fun list(listId: String): Flow<LoadState<ListScreenData>>

    /** The family's favourites and history merged by name, in the server's ranking ([suggestionsFor]). */
    val suggestions: Flow<LoadState<List<Suggestion>>>

    /** Every category once, in the order lists group their items to buy by. */
    val categoryOrder: Flow<LoadState<List<Category>>>

    /** What the member may do, as the module's permission and the session change. */
    val permissions: Flow<ShoppingPermissions>

    /** How many of the member's changes wait to be sent: the offline banner's "{{count}} changes waiting". */
    val waitingChangeCount: Flow<Int>

    /** Whether the outbox is being sent now. */
    val sending: StateFlow<OutboxSending>

    /** How many changes a pass just sent, once it sent any: the "Back online" snackbar. */
    val sent: Flow<Int>

    /** The changes the server didn't apply, for the notice until [dismissDroppedChanges]. */
    val droppedChanges: Flow<List<DroppedChange>>

    suspend fun dismissDroppedChanges()

    suspend fun refreshLists()

    suspend fun refreshList(listId: String)

    suspend fun refreshSuggestions()

    suspend fun refreshCategoryOrder()

    // Through the outbox, offline too.

    /** Adds [item] to [listId]; answers its id, made on the phone. */
    suspend fun addItem(
        listId: String,
        item: NewItem,
    ): String

    /** Ticks [item] as bought, or unticks it; online, it shows as being saved until the server has it. */
    suspend fun setBought(
        listId: String,
        item: ShoppingItem,
        bought: Boolean,
    )

    /** Changes [item]'s fields as [changes] say; nothing when they change nothing. */
    suspend fun editItem(
        listId: String,
        item: ShoppingItem,
        changes: ItemChanges,
    )

    // Online only, once the outbox is sent.

    /** Adds [item] to [listId] or throws why not. Trying again with the same [itemId] never adds it twice. */
    suspend fun addItemNow(
        listId: String,
        itemId: String,
        item: NewItem,
    )

    suspend fun createList(
        name: String,
        isPrivate: Boolean,
    ): ShoppingList

    suspend fun renameList(
        listId: String,
        name: String,
    )

    suspend fun setPinned(
        listId: String,
        pinned: Boolean,
    )

    /** Shares the owner's private list with the family, for good. */
    suspend fun shareList(listId: String)

    /** Archives a list, which makes its name and items read-only, or restores it. */
    suspend fun setArchived(
        listId: String,
        archived: Boolean,
    )

    suspend fun deleteList(listId: String)

    suspend fun deleteItem(
        listId: String,
        itemId: String,
    )

    /**
     * Deletes [itemIds] of [listId] one after another; one already gone counts as deleted. When one fails the rest
     * stay, and the list loads again to show which.
     */
    suspend fun deleteItems(
        listId: String,
        itemIds: Set<String>,
    )

    /**
     * Clears the bought items [itemIds] of [listId], those the member chose; one ticked off since, here or by
     * another member, stays. Answers how many went.
     */
    suspend fun clearBought(
        listId: String,
        itemIds: Set<String>,
    ): Int

    /** Stars [name] as a favourite; a name already starred stays as it is. Answers the favourite's id. */
    suspend fun starFavourite(name: String): String

    /** Unstars a favourite; its history entry stays. */
    suspend fun unstarFavourite(favouriteId: String)

    /** Removes a history entry; a favourite of the same name stays. */
    suspend fun removeHistoryEntry(historyId: String)

    /** Changes the family's category order, every category once; every list regroups by it. */
    suspend fun setCategoryOrder(categories: List<Category>)
}

class ApiShoppingRepository(
    private val queryCache: QueryCache,
    private val signedInApi: SignedInApi,
    private val offlineCopy: OfflineCopyDao,
    private val outbox: Outbox,
    private val sender: OutboxSender,
    private val offlineState: OfflineState,
    enabledModules: EnabledModules,
    session: StateFlow<SessionState>,
    private val clock: Clock = Clock.System,
) : ShoppingRepository {
    // The flows below are made once, so a screen collecting one again on recomposition doesn't load again.

    override val lists: Flow<LoadState<ListsScreenData>> = queryCache.observe(ShoppingQueries.LISTS) { loadLists() }

    override val suggestions: Flow<LoadState<List<Suggestion>>> = queryCache.observe(ShoppingQueries.SUGGESTIONS) { loadSuggestions() }

    override val categoryOrder: Flow<LoadState<List<Category>>> =
        queryCache.observe(ShoppingQueries.CATEGORY_ORDER) { loadCategoryOrder() }

    override val permissions: Flow<ShoppingPermissions> =
        combine(session, enabledModules.permissionOf(ModuleKeys.SHOPPING_LIST), ShoppingPermissions::of).distinctUntilChanged()

    override val waitingChangeCount: Flow<Int> = outbox.count

    override val sending: StateFlow<OutboxSending> = sender.sending

    override val sent: Flow<Int> = sender.sent

    override val droppedChanges: Flow<List<DroppedChange>> = outbox.dropped

    override fun list(listId: String): Flow<LoadState<ListScreenData>> =
        combine(queryCache.observe(ShoppingQueries.list(listId)) { loadList(listId) }, outbox.shownChanges) { state, shown ->
            // The list and the outbox update apart: until the list loaded after the changes the outbox forgot, it
            // would show their items as before for a moment, so what showed last stays.
            if (state is LoadState.Content && state.staleError == null && state.data.appliedCount < shown.forgotten) {
                null
            } else {
                state.mapContent { loaded -> ListScreenData(shownList(loaded.details, shown.changes), loaded.fromOfflineCopy) }
            }
        }.filterNotNull()

    override suspend fun dismissDroppedChanges() = outbox.dismissDropped()

    override suspend fun refreshLists() = queryCache.refresh(ShoppingQueries.LISTS)

    override suspend fun refreshList(listId: String) = queryCache.refresh(ShoppingQueries.list(listId))

    override suspend fun refreshSuggestions() = queryCache.refresh(ShoppingQueries.SUGGESTIONS)

    override suspend fun refreshCategoryOrder() = queryCache.refresh(ShoppingQueries.CATEGORY_ORDER)

    override suspend fun addItem(
        listId: String,
        item: NewItem,
    ): String = outbox.add(listId, item)

    override suspend fun setBought(
        listId: String,
        item: ShoppingItem,
        bought: Boolean,
    ) = outbox.setBought(listId, item, bought, online = !offlineState.isOffline)

    override suspend fun editItem(
        listId: String,
        item: ShoppingItem,
        changes: ItemChanges,
    ) = outbox.edit(listId, item, changes)

    override suspend fun addItemNow(
        listId: String,
        itemId: String,
        item: NewItem,
    ) = changeList(listId) { api -> api.addShoppingItem(listId, item.toRequest(itemId)) }

    override suspend fun createList(
        name: String,
        isPrivate: Boolean,
    ): ShoppingList =
        online(ShoppingQueries.LISTS) { api ->
            api.createShoppingList(CreateShoppingListRequest(name = name, `private` = isPrivate)).body().toShoppingList()
        }

    override suspend fun renameList(
        listId: String,
        name: String,
    ) = changeList(listId) { api -> api.renameShoppingList(listId, RenameShoppingListRequest(name)) }

    override suspend fun setPinned(
        listId: String,
        pinned: Boolean,
    ) = changeList(listId) { api -> if (pinned) api.pinShoppingList(listId) else api.unpinShoppingList(listId) }

    override suspend fun shareList(listId: String) = changeList(listId) { api -> api.shareShoppingList(listId) }

    override suspend fun setArchived(
        listId: String,
        archived: Boolean,
    ) = changeList(listId) { api -> if (archived) api.archiveShoppingList(listId) else api.restoreShoppingList(listId) }

    override suspend fun deleteList(listId: String) {
        changeList(listId) { api -> api.deleteShoppingList(listId) }
        offlineCopy.forgetList(listId)
    }

    override suspend fun deleteItem(
        listId: String,
        itemId: String,
    ) = changeList(listId) { api -> api.deleteShoppingItem(itemId) }

    override suspend fun deleteItems(
        listId: String,
        itemIds: Set<String>,
    ) {
        try {
            sender.whenOutboxEmpty {
                val api = signedInApi.api()
                itemIds.forEach { itemId -> api.deleteItemUnlessGone(itemId) }
            }
        } finally {
            queryCache.invalidate(ShoppingQueries.list(listId))
            queryCache.invalidate(ShoppingQueries.LISTS)
        }
    }

    private suspend fun DefaultApi.deleteItemUnlessGone(itemId: String) {
        try {
            deleteShoppingItem(itemId)
        } catch (problem: ApiProblemException) {
            if (!problem.isNotFound()) throw problem
        }
    }

    override suspend fun clearBought(
        listId: String,
        itemIds: Set<String>,
    ): Int =
        online(
            ShoppingQueries.list(listId),
            ShoppingQueries.LISTS,
        ) { api ->
            // The server takes so many ids at once; more go in several clears.
            itemIds.chunked(CLEAR_BOUGHT_MAX_ITEMS).sumOf { chunk ->
                api
                    .clearBoughtShoppingItems(listId, ClearBoughtShoppingItemsRequest(chunk))
                    .body()
                    .clearedCount
                    .toInt()
            }
        }

    override suspend fun starFavourite(name: String): String =
        online(ShoppingQueries.SUGGESTIONS) { api -> api.starShoppingFavourite(StarShoppingFavouriteRequest(name)).body().id }

    override suspend fun unstarFavourite(favouriteId: String) {
        online(ShoppingQueries.SUGGESTIONS) { api -> api.unstarShoppingFavourite(favouriteId) }
    }

    override suspend fun removeHistoryEntry(historyId: String) {
        online(ShoppingQueries.SUGGESTIONS) { api -> api.removeShoppingHistoryEntry(historyId) }
    }

    override suspend fun setCategoryOrder(categories: List<Category>) {
        val request = ChangeShoppingCategoryOrderRequest(categories.map { category -> category.toRequestCategory() })
        val order = online(ShoppingQueries.LISTS_OF_ITEMS) { api -> api.changeShoppingCategoryOrder(request).body() }
        queryCache.put(ShoppingQueries.CATEGORY_ORDER, order.categories.map { Category.of(it.value) })
    }

    /** A change to one list, after which it and the lists screen load again. */
    private suspend fun changeList(
        listId: String,
        change: suspend (DefaultApi) -> Any,
    ) {
        online(ShoppingQueries.list(listId), ShoppingQueries.LISTS, action = change)
    }

    /** Runs an online-only [action] once the outbox is sent, then has [invalidated] load again. */
    private suspend fun <T> online(
        vararg invalidated: String,
        action: suspend (DefaultApi) -> T,
    ): T {
        val result = sender.whenOutboxEmpty { action(signedInApi.api()) }
        invalidated.forEach(queryCache::invalidate)
        return result
    }

    private suspend fun loadLists(): ListsScreenData =
        onlineOrCopy(
            online = {
                val lists =
                    signedInApi
                        .api()
                        .listShoppingLists()
                        .body()
                        .lists
                        .map { it.toShoppingList() }
                offlineCopy.replaceLists(
                    lists.mapIndexed { position, list -> list.toEntity(position) },
                    openedBefore = (clock.now() - OPENED_LIST_KEPT).toEpochMilliseconds(),
                )
                keepPinnedLists(lists)
                ListsScreenData(lists, fromOfflineCopy = false)
            },
            copy = {
                offlineCopy.lists().takeIf { it.isNotEmpty() }?.let { saved ->
                    ListsScreenData(saved.map { it.toShoppingList() }, fromOfflineCopy = true)
                }
            },
        )

    /**
     * Saves every pinned list's items, so each opens with no signal even if never opened here. They load side
     * by side, as the lists screen waits for them.
     */
    private suspend fun keepPinnedLists(lists: List<ShoppingList>) =
        coroutineScope {
            lists.filter { it.pinned && !it.archived }.forEach { list ->
                launch {
                    try {
                        loadListOnline(list.id)
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (_: Exception) {
                        // The list keeps its last saved copy; it loads again when opened.
                    }
                }
            }
        }

    private suspend fun loadList(listId: String): LoadedList {
        // Read before loading: every change applied by now is in what the server answers.
        val appliedCount = outbox.appliedCount
        return onlineOrCopy(
            online = { LoadedList(loadListOnline(listId), fromOfflineCopy = false, appliedCount) },
            copy = { savedList(listId)?.let { LoadedList(it, fromOfflineCopy = true, appliedCount) } },
        )
    }

    private suspend fun loadListOnline(listId: String): ListDetails {
        val answer =
            try {
                signedInApi.api().getShoppingList(listId).body()
            } catch (problem: ApiProblemException) {
                // Deleted, or another member's private list: the copy can't show it either.
                if (problem.problem.type == NOT_FOUND) offlineCopy.forgetList(listId)
                throw problem
            }
        val details = ListDetails(answer.list.toShoppingList(), answer.items.map { it.toShoppingItem() })
        offlineCopy.replaceList(
            details.list.toEntity(position = Int.MAX_VALUE),
            details.items.mapIndexed { position, item -> item.toEntity(listId, position) },
            savedAt = clock.now().toEpochMilliseconds(),
        )
        return details
    }

    private suspend fun savedList(listId: String): ListDetails? {
        val list = offlineCopy.list(listId)?.takeIf { it.itemsSavedAt != null } ?: return null
        return ListDetails(list.toShoppingList(), offlineCopy.items(listId).map { it.toShoppingItem() })
    }

    private suspend fun loadSuggestions(): List<Suggestion> =
        onlineOrCopy(
            online = {
                val answer = signedInApi.api().getShoppingSuggestions().body()
                offlineCopy.putValue(OfflineValueEntity(OfflineValues.SUGGESTIONS, OfflineJson.encodeToString(answer)))
                answer.toSuggestions()
            },
            copy = {
                offlineCopy.value(OfflineValues.SUGGESTIONS)?.let {
                    OfflineJson.decodeFromString<GetShoppingSuggestions200Response>(it.json).toSuggestions()
                }
            },
        )

    private suspend fun loadCategoryOrder(): List<Category> =
        onlineOrCopy(
            online = {
                val answer = signedInApi.api().getShoppingCategoryOrder().body()
                offlineCopy.putValue(OfflineValueEntity(OfflineValues.CATEGORY_ORDER, OfflineJson.encodeToString(answer)))
                answer.toCategories()
            },
            copy = {
                offlineCopy.value(OfflineValues.CATEGORY_ORDER)?.let {
                    OfflineJson.decodeFromString<GetShoppingCategoryOrder200Response>(it.json).toCategories()
                }
            },
        )

    /**
     * [online]'s answer while online; offline, or with no answer from the server, the phone's [copy], or the
     * failure when there is none. A problem the server answered is never hidden by the copy.
     */
    private suspend fun <T> onlineOrCopy(
        online: suspend () -> T,
        copy: suspend () -> T?,
    ): T {
        if (offlineState.isOffline) return copy() ?: throw NeedsConnectionException()
        return try {
            online()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (problem: ApiProblemException) {
            throw problem
        } catch (unreachable: Exception) {
            copy() ?: throw unreachable
        }
    }

    private class LoadedList(
        val details: ListDetails,
        val fromOfflineCopy: Boolean,
        /** How many changes the outbox had applied when it started loading ([Outbox.appliedCount]). */
        val appliedCount: Long,
    )

    private companion object {
        const val NOT_FOUND = "/problems/not-found"

        /** How many items one clear names, as the server's contract allows (`CLEAR_BOUGHT_MAX_ITEMS`). */
        const val CLEAR_BOUGHT_MAX_ITEMS = 1000

        /** How long a list opened but not pinned keeps its items on the phone without being opened again. */
        val OPENED_LIST_KEPT = 30.days
    }
}

/** The shopping list's QueryCache keys, all under [ROOT], which the outbox sender loads again once it sent. */
object ShoppingQueries {
    const val ROOT = "shopping-list"
    const val LISTS = "$ROOT/lists"
    const val SUGGESTIONS = "$ROOT/suggestions"
    const val CATEGORY_ORDER = "$ROOT/category-order"

    /** Every list's own key, whatever its id. */
    const val LISTS_OF_ITEMS = "$ROOT/list"

    fun list(listId: String): String = "$LISTS_OF_ITEMS/$listId"
}

private fun Category.toRequestCategory(): ChangeShoppingCategoryOrderRequest.Categories =
    ChangeShoppingCategoryOrderRequest.Categories.entries.first { it.value == key }
