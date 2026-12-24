package com.nothomealone.files.upload

import androidx.room3.ColumnInfo
import androidx.room3.Dao
import androidx.room3.Entity
import androidx.room3.Index
import androidx.room3.Insert
import androidx.room3.PrimaryKey
import androidx.room3.Query

/**
 * An upload in a tray, kept so it survives a killed app (docs/mobile-app/decisions/0005,
 * 0006): its cached copy, its tus [location] once created and the [uploadOffset] last confirmed, which the
 * server's own offset overrides on resume. [position] orders the uploads across every tray, as they were
 * picked. Times are epoch milliseconds.
 */
@Entity(tableName = "upload_resume", indices = [Index("conversationId")])
data class UploadResumeEntity(
    @PrimaryKey val id: String,
    /** The tray it is in ([Upload.tray]); the column has the name it had when only chat sent files. */
    @ColumnInfo(name = "conversationId") val tray: String,
    val position: Long,
    val name: String,
    val mediaType: String,
    val size: Long,
    val cachedPath: String,
    /** The upload's tus location; null until it is created. */
    val location: String?,
    val uploadOffset: Long,
    /** The server's `Upload-Expires`, after which [location] is gone. */
    val expiresAt: Long?,
    /** The stored file's id once every byte is in. */
    val fileId: String?,
    /** Why it failed ([UploadFailureKinds]); null while it hasn't. */
    val failure: String?,
    /** A [UploadFailure.TooLarge]'s limit, in bytes. */
    val maxSize: Long?,
)

/** The values of [UploadResumeEntity.failure]. */
object UploadFailureKinds {
    const val TOO_LARGE = "too-large"
    const val STORAGE_NEARLY_FULL = "storage-nearly-full"
    const val FAILED = "failed"
}

/**
 * The uploads' rows. A running upload changes its own row by these updates only, so a row removed meanwhile
 * stays removed.
 */
@Dao
interface UploadResumeDao {
    /** Every upload, in the order they were picked. */
    @Query("SELECT * FROM upload_resume ORDER BY position")
    suspend fun all(): List<UploadResumeEntity>

    @Query("SELECT * FROM upload_resume WHERE id = :id")
    suspend fun upload(id: String): UploadResumeEntity?

    @Query("SELECT MAX(position) FROM upload_resume")
    suspend fun lastPosition(): Long?

    @Insert
    suspend fun insert(uploads: List<UploadResumeEntity>)

    /** Keeps a newly created upload's [location], from byte 0, or forgets it with null to create it again. */
    @Query("UPDATE upload_resume SET location = :location, expiresAt = :expiresAt, uploadOffset = 0 WHERE id = :id")
    suspend fun setLocation(
        id: String,
        location: String?,
        expiresAt: Long?,
    )

    @Query("UPDATE upload_resume SET uploadOffset = :offset WHERE id = :id")
    suspend fun setOffset(
        id: String,
        offset: Long,
    )

    @Query("UPDATE upload_resume SET expiresAt = :expiresAt WHERE id = :id")
    suspend fun setExpiresAt(
        id: String,
        expiresAt: Long?,
    )

    @Query("UPDATE upload_resume SET fileId = :fileId, uploadOffset = size, failure = NULL, maxSize = NULL WHERE id = :id")
    suspend fun setUploaded(
        id: String,
        fileId: String,
    )

    /** Marks the upload failed with [failure] ([UploadFailureKinds]), or queues it again with null. */
    @Query("UPDATE upload_resume SET failure = :failure, maxSize = :maxSize WHERE id = :id")
    suspend fun setFailure(
        id: String,
        failure: String?,
        maxSize: Long?,
    )

    @Query("DELETE FROM upload_resume WHERE id IN (:ids)")
    suspend fun delete(ids: List<String>)

    @Query("DELETE FROM upload_resume")
    suspend fun deleteAll()
}
