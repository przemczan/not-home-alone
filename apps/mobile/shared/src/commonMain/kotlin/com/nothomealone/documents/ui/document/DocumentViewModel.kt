package com.nothomealone.documents.ui.document

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.documents.data.DocumentFile
import com.nothomealone.documents.data.DocumentSharing
import com.nothomealone.documents.data.DocumentsRepository
import com.nothomealone.documents.data.DocumentsViewer
import com.nothomealone.documents.data.FamilyDocument
import com.nothomealone.documents.data.ReminderChoice
import com.nothomealone.documents.data.isOutOfSight
import com.nothomealone.files.FileTransfers
import com.nothomealone.files.SaveOutcome
import com.nothomealone.files.upload.UploadQueue
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** What a document's panels send, one at a time. */
enum class DocumentAction { Share, ChangeReminders, Delete }

/** What came of something done on the document's screen, for it to say. */
sealed interface DocumentNotice {
    /** The server took it: the panel closes, and once deleted, the screen. */
    data class Done(
        val action: DocumentAction,
    ) : DocumentNotice

    /** It wasn't done; the panel stays. */
    data class Failed(
        val action: DocumentAction,
    ) : DocumentNotice

    /** [count] files were saved on the phone. */
    data class Saved(
        val count: Int,
        val inDownloads: Boolean,
    ) : DocumentNotice

    data object SaveFailed : DocumentNotice

    data object OpenFailed : DocumentNotice

    /** No app on the phone opens the file. */
    data object NoApp : DocumentNotice
}

/**
 * One document, for its screen and its earlier versions': the document, its files opened and saved, and what its panels
 * change. Once the member no longer sees it, the copies opened in other apps are deleted from the phone.
 */
class DocumentViewModel(
    val documentId: String,
    private val repository: DocumentsRepository,
    private val fileTransfers: FileTransfers,
    private val uploads: UploadQueue,
    viewer: Flow<DocumentsViewer>,
) : ViewModel() {
    private val busyFiles = MutableStateFlow<Set<String>>(emptySet())
    private val pending = MutableStateFlow<DocumentAction?>(null)
    private val noticesChannel = Channel<DocumentNotice>(Channel.BUFFERED)

    val notices: Flow<DocumentNotice> = noticesChannel.receiveAsFlow()

    val uiState: StateFlow<DocumentUiState> =
        combine(
            repository.document(documentId).onEach { if (it.isOutOfSight()) fileTransfers.deleteOpened() },
            viewer,
            busyFiles,
            pending,
            ::DocumentUiState,
        ).stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), DocumentUiState())

    suspend fun refresh() = repository.refreshDocument(documentId)

    /** A panel picks from the members: asks for them again when they didn't load before. */
    fun onMembersNeeded() {
        if (!uiState.value.viewer.people.accessKnown) viewModelScope.launch { repository.refreshMembers() }
    }

    /** Opens a PDF in the phone's app for it. */
    fun onOpen(file: DocumentFile) =
        withFiles(listOf(file), DocumentNotice.OpenFailed) {
            if (fileTransfers.open(file.url, file.name, file.mediaType)) null else DocumentNotice.NoApp
        }

    /** Saves the originals of [files] on the phone, one after another. */
    fun onSave(files: List<DocumentFile>) =
        withFiles(files, DocumentNotice.SaveFailed) {
            val outcomes = files.map { fileTransfers.save(it.url, it.name, it.mediaType) }.filter { it != SaveOutcome.Cancelled }
            if (outcomes.isEmpty()) null else DocumentNotice.Saved(outcomes.size, outcomes.all { it == SaveOutcome.Downloads })
        }

    /** [chosenMemberIds] only with [DocumentSharing.Chosen]. */
    fun onShare(
        sharing: DocumentSharing,
        chosenMemberIds: List<String>,
    ) = run(DocumentAction.Share) { repository.share(documentId, sharing, chosenMemberIds) }

    fun onChangeReminders(
        reminders: List<ReminderChoice>,
        remindedMemberIds: List<String>,
    ) = run(DocumentAction.ChangeReminders) { repository.changeReminders(documentId, reminders, remindedMemberIds) }

    fun onDelete() {
        val document = uiState.value.document ?: return
        run(DocumentAction.Delete) {
            repository.delete(document.summary)
            fileTransfers.deleteOpened()
        }
    }

    /** Lets go of the files picked in a form that closed because the document went. */
    fun onFormDropped(tray: String) {
        viewModelScope.launch { uploads.discardTrays(tray) }
    }

    private fun withFiles(
        files: List<DocumentFile>,
        failed: DocumentNotice,
        transfer: suspend () -> DocumentNotice?,
    ) {
        val ids = files.map { it.id }.toSet()
        if (ids.isEmpty() || busyFiles.value.any { it in ids }) return
        busyFiles.update { it + ids }
        viewModelScope.launch {
            try {
                transfer()?.let { noticesChannel.send(it) }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                noticesChannel.send(failed)
            } finally {
                busyFiles.update { it - ids }
            }
        }
    }

    private fun run(
        action: DocumentAction,
        send: suspend () -> Unit,
    ) {
        if (pending.value != null) return
        pending.value = action
        viewModelScope.launch {
            val notice =
                try {
                    withContext(NonCancellable) { send() }
                    DocumentNotice.Done(action)
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    DocumentNotice.Failed(action)
                }
            // A deleted document stays pending while its screen closes, so it doesn't show as one no longer shared.
            if (notice != DocumentNotice.Done(DocumentAction.Delete)) pending.value = null
            noticesChannel.send(notice)
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class DocumentUiState(
    val loaded: LoadState<FamilyDocument> = LoadState.Loading,
    val viewer: DocumentsViewer = DocumentsViewer(),
    /** The files being opened or saved, by id. */
    val busyFiles: Set<String> = emptySet(),
    val pending: DocumentAction? = null,
) {
    /** The member doesn't see it any more, or it was deleted: nothing of it shows, whatever was loaded before. */
    val gone: Boolean get() = loaded.isOutOfSight() && pending != DocumentAction.Delete

    /** The document to show; none offline, as documents need a connection, and none once it is gone. */
    val document: FamilyDocument?
        get() = (loaded as? LoadState.Content)?.data?.takeUnless { viewer.offline || loaded.isOutOfSight() }
}
