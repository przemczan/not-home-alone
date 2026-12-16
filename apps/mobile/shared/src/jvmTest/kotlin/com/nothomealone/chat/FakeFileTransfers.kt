package com.nothomealone.chat

import com.nothomealone.chat.files.FileTransfers
import com.nothomealone.chat.files.SaveOutcome
import kotlinx.coroutines.CompletableDeferred

/**
 * [FileTransfers] for the tests: it keeps what was saved and shared, by URL, answers [outcome], and throws
 * [failure] when one is set. With [hold] set, a save waits until it completes, as a long download does.
 */
class FakeFileTransfers : FileTransfers {
    val saved = mutableListOf<String>()
    val shared = mutableListOf<String>()
    var outcome = SaveOutcome.Downloads
    var failure: Exception? = null
    var hold: CompletableDeferred<Unit>? = null

    override suspend fun save(
        url: String,
        name: String,
        mediaType: String,
    ): SaveOutcome {
        saved += url
        hold?.await()
        failure?.let { throw it }
        return outcome
    }

    override suspend fun share(
        url: String,
        name: String,
    ) {
        failure?.let { throw it }
        shared += url
    }
}
