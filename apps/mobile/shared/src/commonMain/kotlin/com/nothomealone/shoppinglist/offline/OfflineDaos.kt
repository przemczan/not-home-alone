package com.nothomealone.shoppinglist.offline

import androidx.room3.Dao
import androidx.room3.Insert
import androidx.room3.OnConflictStrategy
import androidx.room3.Query
import androidx.room3.Transaction
import androidx.room3.Upsert
import kotlinx.coroutines.flow.Flow

/** The shopping list's offline copy: the lists screen, the lists opened or pinned with their items, and kept answers. */
@Dao
abstract class OfflineCopyDao {
    @Query("SELECT * FROM offline_lists ORDER BY position")
    abstract suspend fun lists(): List<OfflineListEntity>

    @Query("SELECT * FROM offline_lists WHERE id = :listId")
    abstract suspend fun list(listId: String): OfflineListEntity?

    @Query("SELECT * FROM offline_items WHERE listId = :listId ORDER BY position")
    abstract suspend fun items(listId: String): List<OfflineItemEntity>

    @Query("SELECT * FROM offline_values WHERE `key` = :key")
    abstract suspend fun value(key: String): OfflineValueEntity?

    @Upsert
    abstract suspend fun putValue(value: OfflineValueEntity)

    @Upsert
    protected abstract suspend fun upsertLists(lists: List<OfflineListEntity>)

    @Upsert
    protected abstract suspend fun upsertList(list: OfflineListEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    protected abstract suspend fun insertItems(items: List<OfflineItemEntity>)

    @Query("DELETE FROM offline_items WHERE listId = :listId")
    protected abstract suspend fun deleteItems(listId: String)

    @Query("DELETE FROM offline_lists WHERE id = :listId")
    protected abstract suspend fun deleteList(listId: String)

    @Query("DELETE FROM offline_lists WHERE id NOT IN (:keep)")
    protected abstract suspend fun deleteListsOtherThan(keep: List<String>)

    @Query("DELETE FROM offline_items WHERE listId NOT IN (SELECT id FROM offline_lists)")
    protected abstract suspend fun deleteOrphanItems()

    @Query(
        "UPDATE offline_lists SET itemsSavedAt = NULL " +
            "WHERE pinned = 0 AND itemsSavedAt IS NOT NULL AND itemsSavedAt < :openedBefore",
    )
    protected abstract suspend fun forgetItemsOpenedBefore(openedBefore: Long)

    @Query("DELETE FROM offline_items WHERE listId IN (SELECT id FROM offline_lists WHERE itemsSavedAt IS NULL)")
    protected abstract suspend fun deleteForgottenItems()

    /**
     * Keeps [lists] as the lists screen, each keeping its saved items. A list gone from the server goes with its
     * items; a list not pinned and not opened since [openedBefore] keeps its card only.
     */
    @Transaction
    open suspend fun replaceLists(
        lists: List<OfflineListEntity>,
        openedBefore: Long,
    ) {
        val saved = lists().associate { it.id to it.itemsSavedAt }
        upsertLists(lists.map { it.copy(itemsSavedAt = saved[it.id]) })
        deleteListsOtherThan(lists.map { it.id })
        forgetItemsOpenedBefore(openedBefore)
        deleteForgottenItems()
        deleteOrphanItems()
    }

    /** Keeps one list's card and items as just loaded, at [savedAt]. */
    @Transaction
    open suspend fun replaceList(
        list: OfflineListEntity,
        items: List<OfflineItemEntity>,
        savedAt: Long,
    ) {
        val position = list(list.id)?.position ?: list.position
        upsertList(list.copy(position = position, itemsSavedAt = savedAt))
        deleteItems(list.id)
        insertItems(items)
    }

    /** Forgets a list the server no longer has for the member, as once it was deleted. */
    @Transaction
    open suspend fun forgetList(listId: String) {
        deleteItems(listId)
        deleteList(listId)
    }
}

/** The outbox of changes made on the phone, and the changes the server didn't apply. */
@Dao
abstract class OutboxDao {
    /** [memberId]'s changes, oldest first, as they change. */
    @Query("SELECT * FROM outbox WHERE memberId = :memberId ORDER BY sequence")
    abstract fun observe(memberId: String): Flow<List<OutboxEntity>>

    /** [memberId]'s changes, oldest first. */
    @Query("SELECT * FROM outbox WHERE memberId = :memberId ORDER BY sequence")
    abstract suspend fun entries(memberId: String): List<OutboxEntity>

    @Query("SELECT COUNT(*) FROM outbox")
    abstract suspend fun count(): Int

    @Insert
    abstract suspend fun insert(entries: List<OutboxEntity>)

    @Query("DELETE FROM outbox WHERE sequence = :sequence")
    abstract suspend fun remove(sequence: Long)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    protected abstract suspend fun insertDropped(change: DroppedChangeEntity)

    /** Moves a change to the dropped changes, in one transaction so it is never in both. */
    @Transaction
    open suspend fun drop(
        entry: OutboxEntity,
        dropped: DroppedChangeEntity,
    ) {
        insertDropped(dropped)
        remove(entry.sequence)
    }

    @Query("SELECT * FROM dropped_changes ORDER BY droppedAt, changeId")
    abstract fun observeDropped(): Flow<List<DroppedChangeEntity>>

    @Query("DELETE FROM dropped_changes")
    abstract suspend fun dismissDropped()
}
