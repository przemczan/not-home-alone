package com.nothomealone.data.local

import androidx.room3.AutoMigration
import androidx.room3.ConstructedBy
import androidx.room3.Database
import androidx.room3.RoomDatabase
import androidx.room3.RoomDatabaseConstructor
import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import com.nothomealone.auth.SignOutCleaner
import com.nothomealone.files.upload.UploadResumeDao
import com.nothomealone.files.upload.UploadResumeEntity
import com.nothomealone.location.phone.LocationQueueDao
import com.nothomealone.location.phone.QueuedPositionEntity
import com.nothomealone.shoppinglist.offline.DroppedChangeEntity
import com.nothomealone.shoppinglist.offline.OfflineCopyDao
import com.nothomealone.shoppinglist.offline.OfflineItemEntity
import com.nothomealone.shoppinglist.offline.OfflineListEntity
import com.nothomealone.shoppinglist.offline.OfflineValueEntity
import com.nothomealone.shoppinglist.offline.OutboxDao
import com.nothomealone.shoppinglist.offline.OutboxEntity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.IO

/**
 * The data the phone keeps on disk (docs/mobile-app/decisions/0006): the shopping list's offline copy and
 * its outbox (live-updates 0007), and chat's uploads to resume (0005). It belongs to the signed-in member,
 * so signing out empties it ([AppDatabaseCleaner]). Version 2 added the uploads, version 3 the positions
 * waiting to be sent (docs/location/decisions/0004), version 4 whether the phone moved at each (0010), version 5
 * what each shopping item was made through (docs/integrations/spec.md), version 6 whether the phone is silent at rest
 * after a position waiting to be sent (docs/mobile-app/decisions/0038).
 */
@Database(
    entities = [
        OfflineListEntity::class,
        OfflineItemEntity::class,
        OfflineValueEntity::class,
        OutboxEntity::class,
        DroppedChangeEntity::class,
        UploadResumeEntity::class,
        QueuedPositionEntity::class,
    ],
    version = 6,
    autoMigrations = [
        AutoMigration(from = 1, to = 2),
        AutoMigration(from = 2, to = 3),
        AutoMigration(from = 3, to = 4),
        AutoMigration(from = 4, to = 5),
        AutoMigration(from = 5, to = 6),
    ],
)
@ConstructedBy(AppDatabaseConstructor::class)
abstract class AppDatabase : RoomDatabase() {
    abstract fun offlineCopyDao(): OfflineCopyDao

    abstract fun outboxDao(): OutboxDao

    abstract fun uploadResumeDao(): UploadResumeDao

    abstract fun locationQueueDao(): LocationQueueDao
}

/** Room's generated constructor of [AppDatabase], one per platform. */
@Suppress("KotlinNoActualForExpect")
expect object AppDatabaseConstructor : RoomDatabaseConstructor<AppDatabase> {
    override fun initialize(): AppDatabase
}

/** Builds the database from a platform's [builder], on the bundled SQLite, its queries off the main thread. */
fun buildAppDatabase(builder: RoomDatabase.Builder<AppDatabase>): AppDatabase =
    builder
        .setDriver(BundledSQLiteDriver())
        .setQueryCoroutineContext(Dispatchers.IO)
        .build()

/** Empties every table on sign-out, as family phones are shared (docs/mobile-app/decisions/0006). */
class AppDatabaseCleaner(
    private val database: AppDatabase,
) : SignOutCleaner {
    override suspend fun clear() = database.clearAllTables()
}
