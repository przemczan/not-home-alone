package com.nothomealone.location.phone

import androidx.room3.Room
import com.nothomealone.data.local.AppDatabase
import com.nothomealone.data.local.AppDatabaseConstructor
import com.nothomealone.data.local.buildAppDatabase
import kotlinx.coroutines.test.runTest
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals

class LocationQueueDaoTest {
    private val database = buildAppDatabase(Room.inMemoryDatabaseBuilder<AppDatabase> { AppDatabaseConstructor.initialize() })
    private val dao = database.locationQueueDao()

    @AfterTest
    fun cleanUp() = database.close()

    private fun position(
        id: String,
        recordedAt: Long,
    ) = QueuedPositionEntity(id, 52.0, 21.0, 10.0, recordedAt, LocationMode.Moving.wire, true, 50)

    @Test
    fun givesTheOldestFirst() =
        runTest {
            dao.add(listOf(position("c", 3), position("a", 1), position("b", 2)), cap = 10)

            assertEquals(listOf("a", "b"), dao.oldest(2).map { it.id })
            dao.remove(listOf("a"))
            assertEquals(listOf("b", "c"), dao.oldest(10).map { it.id })
        }

    @Test
    fun dropsTheOldestPastTheCap() =
        runTest {
            dao.add(listOf(position("a", 1), position("b", 2)), cap = 3)

            val dropped = dao.add(listOf(position("c", 3), position("d", 4)), cap = 3)

            assertEquals(1, dropped)
            assertEquals(listOf("b", "c", "d"), dao.oldest(10).map { it.id })
        }

    @Test
    fun ignoresAPositionAlreadyQueued() =
        runTest {
            dao.add(listOf(position("a", 1)), cap = 10)

            dao.add(listOf(position("a", 5), position("b", 2)), cap = 10)

            assertEquals(listOf(1L, 2L), dao.oldest(10).map { it.recordedAt })
            dao.clear()
            assertEquals(0, dao.count())
        }
}
