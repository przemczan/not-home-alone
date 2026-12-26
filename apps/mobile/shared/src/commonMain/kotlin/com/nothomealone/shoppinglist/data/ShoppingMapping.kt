package com.nothomealone.shoppinglist.data

import com.nothomealone.api.models.CreateShoppingList201Response
import com.nothomealone.api.models.GetShoppingCategoryOrder200Response
import com.nothomealone.api.models.GetShoppingList200ResponseItemsInner
import com.nothomealone.api.models.GetShoppingList200ResponseList
import com.nothomealone.api.models.GetShoppingSuggestions200Response
import com.nothomealone.api.models.ListShoppingLists200ResponseListsInner
import com.nothomealone.madethrough.MadeThrough
import com.nothomealone.madethrough.ThroughConnection
import com.nothomealone.madethrough.madeThroughOf
import com.nothomealone.shoppinglist.offline.OfflineItemEntity
import com.nothomealone.shoppinglist.offline.OfflineListEntity
import com.nothomealone.shoppinglist.offline.OfflineThrough
import kotlin.time.Instant

// The server's answers and the offline copy's rows as the shopping list's own models.

internal fun ListShoppingLists200ResponseListsInner.toShoppingList(): ShoppingList =
    ShoppingList(id, name, ownerId, createdAt, openItemCount.toInt(), boughtItemCount.toInt(), `private`, archivedAt, pinned)

internal fun GetShoppingList200ResponseList.toShoppingList(): ShoppingList =
    ShoppingList(id, name, ownerId, createdAt, openItemCount.toInt(), boughtItemCount.toInt(), `private`, archivedAt, pinned)

internal fun CreateShoppingList201Response.toShoppingList(): ShoppingList =
    ShoppingList(id, name, ownerId, createdAt, openItemCount.toInt(), boughtItemCount.toInt(), `private`, archivedAt, pinned)

internal fun GetShoppingList200ResponseItemsInner.toShoppingItem(): ShoppingItem =
    ShoppingItem(
        id = id,
        name = name,
        quantity = quantity,
        unit = unit?.let { ItemUnit.of(it.value) },
        category = Category.of(category.value),
        note = note,
        addedBy = addedBy,
        addedAt = addedAt,
        boughtBy = boughtBy,
        boughtAt = boughtAt,
        madeThrough = madeThroughOf(addedThrough, changedThrough),
    )

internal fun GetShoppingSuggestions200Response.toSuggestions(): List<Suggestion> =
    suggestions.map { suggestion ->
        Suggestion(
            name = suggestion.name,
            historyId = suggestion.historyId,
            favouriteId = suggestion.favouriteId,
            category = Category.of(suggestion.category.value),
            unit = suggestion.unit?.let { ItemUnit.of(it.value) },
            lastQuantity = suggestion.lastQuantity,
            timesBought = suggestion.timesBought.toInt(),
            lastBoughtAt = suggestion.lastBoughtAt,
        )
    }

internal fun GetShoppingCategoryOrder200Response.toCategories(): List<Category> = categories.map { Category.of(it.value) }

internal fun ShoppingList.toEntity(position: Int): OfflineListEntity =
    OfflineListEntity(
        id = id,
        name = name,
        ownerId = ownerId,
        createdAt = createdAt.toEpochMilliseconds(),
        openItemCount = openItemCount,
        boughtItemCount = boughtItemCount,
        isPrivate = isPrivate,
        archivedAt = archivedAt?.toEpochMilliseconds(),
        pinned = pinned,
        position = position,
        itemsSavedAt = null,
    )

internal fun OfflineListEntity.toShoppingList(): ShoppingList =
    ShoppingList(
        id = id,
        name = name,
        ownerId = ownerId,
        createdAt = Instant.fromEpochMilliseconds(createdAt),
        openItemCount = openItemCount,
        boughtItemCount = boughtItemCount,
        isPrivate = isPrivate,
        archivedAt = archivedAt?.let(Instant::fromEpochMilliseconds),
        pinned = pinned,
    )

internal fun ShoppingItem.toEntity(
    listId: String,
    position: Int,
): OfflineItemEntity =
    OfflineItemEntity(
        listId = listId,
        id = id,
        name = name,
        quantity = quantity,
        unit = unit?.key,
        category = category.key,
        note = note,
        addedBy = addedBy,
        addedAt = addedAt.toEpochMilliseconds(),
        boughtBy = boughtBy,
        boughtAt = boughtAt?.toEpochMilliseconds(),
        position = position,
        addedThrough = madeThrough.added?.toOffline(),
        changedThrough = madeThrough.changed?.toOffline(),
    )

internal fun OfflineItemEntity.toShoppingItem(): ShoppingItem =
    ShoppingItem(
        id = id,
        name = name,
        quantity = quantity,
        unit = ItemUnit.of(unit),
        category = Category.of(category),
        note = note,
        addedBy = addedBy,
        addedAt = Instant.fromEpochMilliseconds(addedAt),
        boughtBy = boughtBy,
        boughtAt = boughtAt?.let(Instant::fromEpochMilliseconds),
        madeThrough = MadeThrough(addedThrough?.toThroughConnection(), changedThrough?.toThroughConnection()),
    )

private fun ThroughConnection.toOffline() = OfflineThrough(id, name, memberId)

private fun OfflineThrough.toThroughConnection() = ThroughConnection(id, name, memberId)
