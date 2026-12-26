package com.nothomealone.shoppinglist.offline

import androidx.room3.Embedded
import androidx.room3.Entity
import androidx.room3.Index
import androidx.room3.PrimaryKey

/**
 * A list of the lists screen as last loaded, in the server's order ([position]). Its items are kept too once
 * it was opened, or because it is pinned ([itemsSavedAt]), so it opens with no signal. Times
 * are epoch milliseconds.
 */
@Entity(tableName = "offline_lists")
data class OfflineListEntity(
    @PrimaryKey val id: String,
    val name: String,
    val ownerId: String,
    val createdAt: Long,
    val openItemCount: Int,
    val boughtItemCount: Int,
    val isPrivate: Boolean,
    val archivedAt: Long?,
    val pinned: Boolean,
    val position: Int,
    /** When the list's items were last saved; null while only its card is kept. */
    val itemsSavedAt: Long?,
)

/** An item of a list kept offline, in the server's order within its list ([position]). */
@Entity(tableName = "offline_items", primaryKeys = ["listId", "id"], indices = [Index("listId")])
data class OfflineItemEntity(
    val listId: String,
    val id: String,
    val name: String,
    val quantity: Double,
    val unit: String?,
    val category: String,
    val note: String?,
    val addedBy: String,
    val addedAt: Long,
    val boughtBy: String?,
    val boughtAt: Long?,
    val position: Int,
    @Embedded(prefix = "addedThrough_") val addedThrough: OfflineThrough? = null,
    @Embedded(prefix = "changedThrough_") val changedThrough: OfflineThrough? = null,
)

/** The connection an item kept offline was added or changed through. */
data class OfflineThrough(
    val id: String,
    val name: String,
    val memberId: String?,
)

/** A whole answer kept as JSON by its key, such as the category order and the suggestions ([OfflineValues]). */
@Entity(tableName = "offline_values")
data class OfflineValueEntity(
    @PrimaryKey val key: String,
    val json: String,
)

/**
 * A change made on the phone, waiting to be sent (live-updates 0007), in the order it was made
 * ([sequence]). [changeId] is a UUID made on the phone, sent as the `Idempotency-Key`; for an add it is the
 * new item's [itemId] too. [payload] is the route's JSON body: the new item's fields for an add, the changed
 * fields for an edit, none for a tick or an untick.
 */
@Entity(tableName = "outbox", indices = [Index("memberId")])
data class OutboxEntity(
    @PrimaryKey(autoGenerate = true) val sequence: Long = 0,
    val changeId: String,
    val kind: String,
    val listId: String,
    val itemId: String,
    /** The item's name when the change was made, for the notice should the change be dropped. */
    val itemName: String,
    val memberId: String,
    val createdAt: Long,
    val payload: String?,
)

/** An outbox change that was never applied, named in the notice until the member dismisses it. */
@Entity(tableName = "dropped_changes")
data class DroppedChangeEntity(
    @PrimaryKey val changeId: String,
    val itemName: String,
    /** The server's problem type, or null when the change was too old to send. */
    val problemType: String?,
    val droppedAt: Long,
)

/** The keys of [OfflineValueEntity]. */
object OfflineValues {
    const val CATEGORY_ORDER = "category-order"
    const val SUGGESTIONS = "suggestions"
}
