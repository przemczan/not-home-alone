package com.nothomealone.chat.ui

import com.nothomealone.chat.data.MessageFile
import com.nothomealone.chat.files.FileTransfers
import com.nothomealone.chat.files.SaveOutcome
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * Saves and shares the files a screen of chat shows, through [fileTransfers]: each runs in the screen's
 * [scope], and [onNotice] hears where a file went, or that it failed.
 */
class FileDownloads(
    private val fileTransfers: FileTransfers,
    private val scope: CoroutineScope,
    private val onNotice: suspend (ChatNotice) -> Unit,
) {
    private val mutableSaving = MutableStateFlow<Set<String>>(emptySet())

    /** The ids of the files whose original is being saved. */
    val saving: StateFlow<Set<String>> = mutableSaving.asStateFlow()

    /** Saves the original; one already being saved isn't saved again. */
    fun onDownload(file: MessageFile) {
        if (file.id in mutableSaving.value) return
        mutableSaving.update { it + file.id }
        scope.launch {
            try {
                when (fileTransfers.save(file.url, file.name, file.mediaType)) {
                    SaveOutcome.Downloads -> {
                        onNotice(ChatNotice.Saved(inDownloads = true))
                    }

                    SaveOutcome.ChosenPlace -> {
                        onNotice(ChatNotice.Saved(inDownloads = false))
                    }

                    SaveOutcome.Cancelled -> {}
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                onNotice(ChatNotice.SaveFailed)
            } finally {
                mutableSaving.update { it - file.id }
            }
        }
    }

    /** Hands the image's display copy, or the original when it has none, to the share sheet. */
    fun onShare(file: MessageFile) {
        scope.launch {
            try {
                fileTransfers.share(file.displayUrl ?: file.url, file.name)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                onNotice(ChatNotice.Failed(exception))
            }
        }
    }
}
