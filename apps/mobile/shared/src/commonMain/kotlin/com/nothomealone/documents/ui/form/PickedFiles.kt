package com.nothomealone.documents.ui.form

import com.nothomealone.documents.data.MAX_FILES_PER_DOCUMENT
import com.nothomealone.files.upload.PickedFile
import com.nothomealone.files.upload.UploadQueue
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlin.uuid.ExperimentalUuidApi
import kotlin.uuid.Uuid

/** The upload trays of documents' forms start so; each open form has one of its own. */
const val DOCUMENT_FORM_TRAYS: String = "document-form/"

@OptIn(ExperimentalUuidApi::class)
fun newDocumentFormTray(): String = DOCUMENT_FORM_TRAYS + Uuid.random()

/** Why picked files didn't join the form. */
enum class PickProblem {
    /** More were picked than the document has room for: those past it were left out. */
    TooMany,

    /** They couldn't be read or copied. */
    Unreadable,
}

/** The files of a document's form while it is open: the ones it holds in [order], and the picked ones sent through [tray]. */
class PickedFiles(
    private val tray: String,
    private val queue: UploadQueue,
    private val scope: CoroutineScope,
    private val order: MutableStateFlow<FormFileOrder>,
) {
    private val problemsChannel = Channel<PickProblem>(Channel.BUFFERED)

    val problems: Flow<PickProblem> = problemsChannel.receiveAsFlow()

    val files: StateFlow<FormFiles> =
        combine(order, queue.uploads(tray)) { held, uploads -> held.with(uploads) }
            .stateIn(scope, SharingStarted.Eagerly, order.value.with(emptyList()))

    init {
        // Another form's files are of no use to anyone once this one opens.
        scope.launch { queue.discardTrays(DOCUMENT_FORM_TRAYS, except = tray) }
    }

    fun onPicked(picked: List<PickedFile>) {
        scope.launch {
            val fitting = picked.take(files.value.room)
            try {
                if (fitting.isNotEmpty()) queue.add(tray, fitting)
                if (fitting.size < picked.size) problemsChannel.send(PickProblem.TooMany)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                problemsChannel.send(PickProblem.Unreadable)
            }
        }
    }

    /** Stops or drops a picked file, or marks one the document has to be deleted once saved. */
    fun onRemove(fileId: String) {
        if (files.value.files.any { it is FormFile.Picked && it.id == fileId }) {
            queue.remove(fileId)
        } else {
            order.update { it.removed(fileId) }
        }
    }

    fun onKeep(fileId: String) = order.update { it.kept(fileId) }

    fun onMove(
        fileId: String,
        to: Int,
    ) = order.update { it.moved(files.value.files, fileId, to) }

    fun onRetry(fileId: String) = queue.retry(fileId)

    /** Names the upload the server stored as [storedId] and can't read, and lets go of its file. */
    fun refuse(storedId: String) {
        val upload = files.value.uploadOf(storedId) ?: return
        val shown = files.value.files
        order.update { it.refused(shown, upload) }
        queue.remove(upload.id)
    }

    /** Once the document has the files: empties the tray, keeping them on the server. */
    suspend fun sent() =
        queue.sent(
            tray,
            files.value.files
                .filterIsInstance<FormFile.Picked>()
                .map { it.id },
        )

    /** Once the form is given up: its files go from the phone and the server. */
    fun discard() {
        scope.launch { queue.discardTrays(tray) }
    }

    /** Whether a form with these files can be sent. */
    val sendable: Boolean get() = files.value.run { ready && count in 1..MAX_FILES_PER_DOCUMENT }
}
