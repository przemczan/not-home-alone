package com.nothomealone.files.upload

import com.nothomealone.files.upload.PickedFile
import com.nothomealone.files.upload.Upload
import com.nothomealone.files.upload.UploadQueue
import com.nothomealone.files.upload.UploadState
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update

/**
 * An [UploadQueue] the tests drive: [add] puts each picked file in the tray as Waiting, named by its URI's
 * last segment, and [setState] moves one on. Each call is recorded in [calls], such as `retry u1`;
 * [addFailure] makes [add] throw, and [copying] holds [add] until it completes, as a slow copy into the cache.
 */
class FakeUploadQueue : UploadQueue {
    val calls = mutableListOf<String>()
    val trays = MutableStateFlow<List<Upload>>(emptyList())
    val maxFileSizeState = MutableStateFlow<Long?>(null)
    var addFailure: Exception? = null
    var copying: CompletableDeferred<Unit>? = null
    private var next = 1

    override fun uploads(tray: String): Flow<List<Upload>> = trays.map { all -> all.filter { it.tray == tray } }

    override val maxFileSize: Flow<Long?> = maxFileSizeState

    override suspend fun add(
        tray: String,
        files: List<PickedFile>,
    ) {
        calls += "add $tray ${files.joinToString(",") { it.uri }}"
        copying?.await()
        addFailure?.let { throw it }
        trays.update { all -> all + files.map { upload(tray, "u${next++}", it.uri.substringAfterLast('/')) } }
    }

    override fun retry(uploadId: String) {
        calls += "retry $uploadId"
    }

    override fun remove(uploadId: String) {
        calls += "remove $uploadId"
        trays.update { all -> all.filterNot { it.id == uploadId } }
    }

    override suspend fun sent(
        tray: String,
        uploadIds: List<String>,
    ) {
        calls += "sent $tray ${uploadIds.joinToString(",")}"
        trays.update { all -> all.filterNot { it.id in uploadIds } }
    }

    override suspend fun discardTrays(
        prefix: String,
        except: String?,
    ) = trays.update { all -> all.filterNot { it.tray.startsWith(prefix) && it.tray != except } }

    override suspend fun resume() {}

    fun setState(
        uploadId: String,
        state: UploadState,
    ) = trays.update { all -> all.map { if (it.id == uploadId) it.copy(state = state) else it } }

    companion object {
        fun upload(
            tray: String,
            id: String,
            name: String,
            size: Long = 3_250_586,
            mediaType: String = "image/jpeg",
            state: UploadState = UploadState.Waiting,
        ) = Upload(
            id = id,
            tray = tray,
            name = name,
            mediaType = mediaType,
            size = size,
            state = state,
            cachedPath = "/nowhere/$id",
        )
    }
}
