package com.nothomealone.files.upload

import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import platform.Foundation.NSItemProvider
import kotlin.uuid.Uuid

/**
 * Photos and videos picked from the library and not loaded yet, each under the reference its [PickedFile] has. The
 * upload queue loads them, so the screen shows them coming, and they come also when the member leaves it.
 */
internal object PickedPhotos {
    private val lock = Mutex()
    private val waiting = mutableMapOf<String, NSItemProvider>()

    /** Keeps [item] and answers its reference. */
    suspend fun keep(item: NSItemProvider): String =
        lock.withLock { "photo:${Uuid.random()}".also { reference -> waiting[reference] = item } }

    /** The item kept under [reference], once; null for any other, such as a file's path. */
    suspend fun take(reference: String): NSItemProvider? = lock.withLock { waiting.remove(reference) }

    suspend fun forgetAll() = lock.withLock { waiting.clear() }
}
