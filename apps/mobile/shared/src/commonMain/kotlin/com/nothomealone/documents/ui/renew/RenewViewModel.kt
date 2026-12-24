package com.nothomealone.documents.ui.renew

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.api.isNotFound
import com.nothomealone.documents.data.DocumentsRepository
import com.nothomealone.documents.data.DocumentsViewer
import com.nothomealone.documents.data.FamilyDocument
import com.nothomealone.documents.data.isChangedSince
import com.nothomealone.documents.data.isFileNotUsable
import com.nothomealone.documents.data.unsupportedFileId
import com.nothomealone.documents.ui.form.DocumentSaveFailure
import com.nothomealone.documents.ui.form.FormFileOrder
import com.nothomealone.documents.ui.form.FormFiles
import com.nothomealone.documents.ui.form.PickedFiles
import com.nothomealone.documents.ui.form.formFileOrderOf
import com.nothomealone.files.upload.UploadQueue
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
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
import kotlinx.coroutines.withContext
import kotlinx.datetime.LocalDate
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * Renewing [document]: its new date and its new files, kept as a form's are. Changed by someone meanwhile, the newer
 * document takes its place, what was picked stays, and the panel says so before the member renews again.
 */
class RenewViewModel(
    document: FamilyDocument,
    tray: String,
    private val savedState: SavedStateHandle,
    private val repository: DocumentsRepository,
    uploadQueue: UploadQueue,
    viewer: Flow<DocumentsViewer>,
) : ViewModel() {
    private val documentId = document.summary.id
    private val kept =
        savedState.get<String>(KEPT)?.let { Json.decodeFromString<KeptRenewal>(it) }
            ?: KeptRenewal(document.version, document.summary.expiresOn, null, formFileOrderOf())
    private val renewal = MutableStateFlow(RenewalState(kept.baseVersion, kept.now, kept.newDate))
    private val order = MutableStateFlow(kept.order)
    private val renewedChannel = Channel<FamilyDocument>(Channel.CONFLATED)

    val files: PickedFiles = PickedFiles(tray, uploadQueue, viewModelScope, order)

    /** The document as renewed: the panel closes. */
    val renewed: Flow<FamilyDocument> = renewedChannel.receiveAsFlow()

    val uiState: StateFlow<RenewUiState> =
        combine(renewal, files.files, uploadQueue.maxFileSize, viewer, ::uiStateOf)
            .stateIn(viewModelScope, SharingStarted.Eagerly, uiStateOf(renewal.value, files.files.value, null, DocumentsViewer()))

    init {
        viewModelScope.launch {
            combine(renewal, order) { state, files -> KeptRenewal(state.baseVersion, state.now, state.newDate, files) }
                .collect { savedState[KEPT] = Json.encodeToString(it) }
        }
    }

    fun onDateChange(date: LocalDate) = renewal.update { it.copy(newDate = date, failure = null) }

    fun onRenew() {
        val state = renewal.value
        val date = state.newDate
        if (state.renewing || date == null || !state.isLater || !files.sendable) return
        renewal.update { it.copy(renewing = true, failure = null, changedMeanwhile = null) }
        viewModelScope.launch {
            try {
                withContext(NonCancellable) {
                    renewedChannel.send(repository.renew(documentId, date, files.files.value.fileIds, state.baseVersion))
                    files.sent()
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                if (error.isChangedSince()) followSaved() else failed(error)
            }
        }
    }

    /** The renewal is given up. */
    fun onDiscard() {
        files.discard()
    }

    private suspend fun followSaved() {
        try {
            val latest = repository.latest(documentId)
            renewal.update {
                it.copy(
                    baseVersion = latest.version,
                    now = latest.summary.expiresOn,
                    renewing = false,
                    changedMeanwhile = ChangedMeanwhile(latest.updatedBy),
                )
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            failed(error)
        }
    }

    private suspend fun failed(error: Exception) {
        error.unsupportedFileId()?.let {
            files.refuse(it)
            renewal.update { state -> state.copy(renewing = false) }
            return
        }
        val failure = if (error.isFileNotUsable()) DocumentSaveFailure.FilesNotUsable else DocumentSaveFailure.Failed
        renewal.update { it.copy(renewing = false, failure = failure) }
        // Gone since: the screen under the panel then says so.
        if (error.isNotFound()) repository.refreshDocument(documentId)
    }

    private fun uiStateOf(
        state: RenewalState,
        files: FormFiles,
        maxFileSize: Long?,
        viewer: DocumentsViewer,
    ): RenewUiState =
        RenewUiState(
            now = state.now,
            newDate = state.newDate,
            notLater = state.newDate != null && !state.isLater,
            files = files,
            renewing = state.renewing,
            failure = state.failure,
            changedMeanwhile = state.changedMeanwhile,
            maxFileSize = maxFileSize,
            viewer = viewer,
        )

    private companion object {
        const val KEPT = "renewal"
    }
}

/** Someone changed the document while it was being renewed; [by] is null when the server doesn't know who. */
data class ChangedMeanwhile(
    val by: String?,
)

/** What the renewal keeps when Android ends the app. */
@Serializable
private data class KeptRenewal(
    val baseVersion: Long,
    val now: LocalDate?,
    val newDate: LocalDate?,
    val order: FormFileOrder,
)

private data class RenewalState(
    val baseVersion: Long,
    val now: LocalDate?,
    val newDate: LocalDate?,
    val renewing: Boolean = false,
    val failure: DocumentSaveFailure? = null,
    val changedMeanwhile: ChangedMeanwhile? = null,
) {
    val isLater: Boolean get() = newDate != null && (now == null || newDate > now)
}

data class RenewUiState(
    /** The date it has now; null for none. */
    val now: LocalDate?,
    val newDate: LocalDate? = null,
    /** The picked date isn't after [now], which the panel says. */
    val notLater: Boolean = false,
    val files: FormFiles = FormFiles(),
    val renewing: Boolean = false,
    val failure: DocumentSaveFailure? = null,
    val changedMeanwhile: ChangedMeanwhile? = null,
    val maxFileSize: Long? = null,
    val viewer: DocumentsViewer = DocumentsViewer(),
) {
    val hasChanges: Boolean get() = newDate != null || files.changed

    /** Whether Renew can be tapped; until then the wide button is grey. */
    val ready: Boolean get() = newDate != null && !notLater && files.count > 0 && !files.tooMany && files.ready && !viewer.offline
}
