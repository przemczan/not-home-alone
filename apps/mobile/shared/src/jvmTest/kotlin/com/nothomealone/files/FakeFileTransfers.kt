package com.nothomealone.files

import com.nothomealone.files.FileTransfers
import com.nothomealone.files.SaveOutcome
import kotlinx.coroutines.CompletableDeferred

/**
 * [FileTransfers] for the tests: it keeps what was saved, shared and opened, by URL, answers [outcome], and throws
 * [failure] when one is set. With [hold] set, a save waits until it completes, as a long download does.
 */
class FakeFileTransfers : FileTransfers {
    val saved = mutableListOf<String>()
    val shared = mutableListOf<String>()
    val opened = mutableListOf<String>()

    /** Whether the phone has an app that opens the file. */
    var opens = true
    var openedDeleted = 0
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

    override suspend fun open(
        url: String,
        name: String,
        mediaType: String,
    ): Boolean {
        failure?.let { throw it }
        opened += url
        return opens
    }

    override suspend fun deleteOpened() {
        openedDeleted++
    }
}
