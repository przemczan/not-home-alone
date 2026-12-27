package com.nothomealone.data.local

import androidx.room3.Room
import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import androidx.sqlite.execSQL
import com.nothomealone.files.upload.UploadResumeEntity
import com.nothomealone.location.phone.QueuedPositionEntity
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals

/** A phone's database from before an update opens with its data, migrated by the exported schemas. */
class AppDatabaseMigrationTest {
    private val directory = Files.createTempDirectory("app-database-migration-test").toFile()

    @AfterTest
    fun cleanUp() {
        directory.deleteRecursively()
    }

    @Test
    fun version1OpensWithItsDataAndTheUploadsTable() =
        runTest {
            val path = directory.resolve("nothomealone.db").absolutePath
            createVersion(path, SCHEMA_1, version = 1)

            val database = buildAppDatabase(Room.databaseBuilder<AppDatabase>(name = path) { AppDatabaseConstructor.initialize() })
            try {
                assertEquals(listOf("Weekly shop"), database.offlineCopyDao().lists().map { it.name })
                val upload =
                    UploadResumeEntity(
                        id = "u1",
                        tray = "c1",
                        position = 1,
                        name = "photo.jpg",
                        mediaType = "image/jpeg",
                        size = 12,
                        cachedPath = "/cache/chat-uploads/u1.jpg",
                        location = null,
                        uploadOffset = 0,
                        expiresAt = null,
                        fileId = null,
                        failure = null,
                        maxSize = null,
                    )
                database.uploadResumeDao().insert(listOf(upload))
                assertEquals(listOf(upload), database.uploadResumeDao().all())
            } finally {
                database.close()
            }
        }

    @Test
    fun version2OpensWithItsDataAndTheLocationQueue() =
        runTest {
            val path = directory.resolve("nothomealone.db").absolutePath
            createVersion(path, SCHEMA_2, version = 2)

            val database = buildAppDatabase(Room.databaseBuilder<AppDatabase>(name = path) { AppDatabaseConstructor.initialize() })
            try {
                assertEquals(listOf("Weekly shop"), database.offlineCopyDao().lists().map { it.name })
                val position = QueuedPositionEntity("p1", 52.2, 21.0, 10.0, 1_000, "moving", true, 80)
                database.locationQueueDao().add(listOf(position), cap = 10)
                assertEquals(listOf(position), database.locationQueueDao().oldest(10))
            } finally {
                database.close()
            }
        }

    @Test
    fun version3OpensWithItsQueueNotSayingWhetherThePhoneMoved() =
        runTest {
            val path = directory.resolve("nothomealone.db").absolutePath
            createVersion(path, SCHEMA_3, version = 3)
            BundledSQLiteDriver().open(path).use {
                it.execSQL(
                    "INSERT INTO location_queue (id, latitude, longitude, accuracyM, recordedAt, mode, batteryPercent) " +
                        "VALUES ('p1', 52.2, 21.0, 10.0, 1000, 'live', 80)",
                )
            }

            val database = buildAppDatabase(Room.databaseBuilder<AppDatabase>(name = path) { AppDatabaseConstructor.initialize() })
            try {
                assertEquals(
                    listOf(QueuedPositionEntity("p1", 52.2, 21.0, 10.0, 1_000, "live", null, 80)),
                    database.locationQueueDao().oldest(10),
                )
            } finally {
                database.close()
            }
        }

    @Test
    fun version4OpensWithItsItemsMadeDirectly() =
        runTest {
            val path = directory.resolve("nothomealone.db").absolutePath
            createVersion(path, SCHEMA_4, version = 4)
            BundledSQLiteDriver().open(path).use {
                it.execSQL(
                    "INSERT INTO offline_items (listId, id, name, quantity, category, addedBy, addedAt, position) " +
                        "VALUES ('l1', 'i1', 'Milk', 1.0, 'dairy', 'm1', 0, 0)",
                )
            }

            val database = buildAppDatabase(Room.databaseBuilder<AppDatabase>(name = path) { AppDatabaseConstructor.initialize() })
            try {
                val milk = database.offlineCopyDao().items("l1").single()
                assertEquals(listOf("Milk", null, null), listOf(milk.name, milk.addedThrough, milk.changedThrough))
            } finally {
                database.close()
            }
        }

    /** Makes the tables of [version] as its exported [schemaFile] has them, with one list in them. */
    private fun createVersion(
        path: String,
        schemaFile: String,
        version: Int,
    ) {
        val schema =
            Json
                .parseToJsonElement(File(schemaFile).readText())
                .jsonObject
                .getValue("database")
                .jsonObject
        val connection = BundledSQLiteDriver().open(path)
        try {
            schema.getValue("entities").jsonArray.map { it.jsonObject }.forEach { entity ->
                val table = entity.string("tableName")
                connection.execSQL(entity.string("createSql").replace("\${TABLE_NAME}", table))
                entity["indices"]?.jsonArray?.forEach { index ->
                    connection.execSQL(index.jsonObject.string("createSql").replace("\${TABLE_NAME}", table))
                }
            }
            schema.getValue("setupQueries").jsonArray.forEach { connection.execSQL(it.jsonPrimitive.content) }
            connection.execSQL(
                "INSERT INTO offline_lists VALUES ('l1', 'Weekly shop', 'm1', 0, 1, 0, 0, NULL, 0, 0, NULL)",
            )
            connection.execSQL("PRAGMA user_version = $version")
        } finally {
            connection.close()
        }
    }

    private fun JsonObject.string(key: String): String = getValue(key).jsonPrimitive.content

    private companion object {
        /** Relative to the shared module, where the tests run. */
        const val SCHEMA_1 = "schemas/com.nothomealone.data.local.AppDatabase/1.json"
        const val SCHEMA_2 = "schemas/com.nothomealone.data.local.AppDatabase/2.json"
        const val SCHEMA_3 = "schemas/com.nothomealone.data.local.AppDatabase/3.json"
        const val SCHEMA_4 = "schemas/com.nothomealone.data.local.AppDatabase/4.json"
    }
}
