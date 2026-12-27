package com.nothomealone.location.phone

import androidx.room3.Dao
import androidx.room3.Entity
import androidx.room3.Index
import androidx.room3.Insert
import androidx.room3.OnConflictStrategy
import androidx.room3.PrimaryKey
import androidx.room3.Query
import androidx.room3.Transaction

/**
 * A position waiting to be sent (docs/location/decisions/0004-sending-and-offline-queue.md): every fix goes
 * here first, connected or not. [id] is made on the phone, so a position sent again is ignored.
 */
@Entity(tableName = "location_queue", indices = [Index("recordedAt")])
data class QueuedPositionEntity(
    @PrimaryKey val id: String,
    val latitude: Double,
    val longitude: Double,
    val accuracyM: Double,
    /** When the fix was taken, in epoch milliseconds. */
    val recordedAt: Long,
    /** [LocationMode.wire]. */
    val mode: String,
    /** Whether the phone was moving then, as [ModeSwitcher.moving] says; null while it didn't know. */
    val moving: Boolean?,
    val batteryPercent: Int?,
    /** [LocationFix.silentAtRest]; null for a fix that isn't. */
    val silentAtRest: Boolean? = null,
)

@Dao
abstract class LocationQueueDao {
    /** Puts [positions] in, then drops the oldest past [cap]; answers how many were dropped. */
    @Transaction
    open suspend fun add(
        positions: List<QueuedPositionEntity>,
        cap: Int,
    ): Int {
        insert(positions)
        val over = count() - cap
        if (over > 0) dropOldest(over)
        return over.coerceAtLeast(0)
    }

    /** The oldest [limit] positions, oldest first. */
    @Query("SELECT * FROM location_queue ORDER BY recordedAt, id LIMIT :limit")
    abstract suspend fun oldest(limit: Int): List<QueuedPositionEntity>

    @Query("DELETE FROM location_queue WHERE id IN (:ids)")
    abstract suspend fun remove(ids: List<String>)

    @Query("SELECT COUNT(*) FROM location_queue")
    abstract suspend fun count(): Int

    @Query("DELETE FROM location_queue")
    abstract suspend fun clear()

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    protected abstract suspend fun insert(positions: List<QueuedPositionEntity>)

    @Query("DELETE FROM location_queue WHERE id IN (SELECT id FROM location_queue ORDER BY recordedAt, id LIMIT :count)")
    protected abstract suspend fun dropOldest(count: Int)
}
