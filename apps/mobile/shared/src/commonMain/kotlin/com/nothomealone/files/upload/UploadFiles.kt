package com.nothomealone.files.upload

import io.ktor.utils.io.ByteReadChannel

/**
 * A file the member picked, took with the camera or shared in from another app, by the platform's
 * reference to it: a `content://` URI on Android, on iOS the path of the app's own copy or a photo yet to load. [isCapture] marks a
 * camera capture in a file of the app's own, which is deleted once it is copied.
 */
data class PickedFile(
    val uri: String,
    val isCapture: Boolean = false,
)

/** What a file is, as the tray and the share screen name it. */
data class FileDescription(
    val name: String,
    val mediaType: String,
    val size: Long,
)

/** A picked file's copy in the app's cache, which the upload reads from and resumes from. */
data class CachedFile(
    val path: String,
    val description: FileDescription,
)

/**
 * The app's cache of files to upload (docs/mobile-app/decisions/0005). A picked file is copied in first,
 * as some apps grant access to a shared file only briefly, and the copy lets an upload resume after a
 * restart; the copy is deleted once its message or document is sent, or the upload is cancelled or expires.
 */
interface UploadFileStore {
    /** [file]'s name, kind and size, read without copying it. */
    suspend fun describe(file: PickedFile): FileDescription

    /** Copies [file] into the cache. */
    suspend fun copyIn(file: PickedFile): CachedFile

    /** The cached copy at [path], from byte [from] on; [CachedCopyMissingException] when it is gone. */
    fun read(
        path: String,
        from: Long,
    ): ByteReadChannel

    /**
     * Where the cached copy at [path], as [copyIn] answered it, is now: iOS gives the app's folders a new address
     * with each update of the app, so a path kept from before leads nowhere.
     */
    fun locate(path: String): String = path

    /** Deletes one cached copy; one already gone is no error. */
    suspend fun delete(path: String)

    /** Deletes every cached copy, on sign-out. */
    suspend fun deleteAll()
}

/** A cached copy is gone, such as when Android cleared the app's cache: its upload can't go on. */
class CachedCopyMissingException(
    path: String,
) : IllegalStateException("The cached copy $path is gone")
