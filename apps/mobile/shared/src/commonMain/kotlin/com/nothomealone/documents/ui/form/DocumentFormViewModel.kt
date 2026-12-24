package com.nothomealone.documents.ui.form

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.api.isNotFound
import com.nothomealone.documents.data.DocumentFile
import com.nothomealone.documents.data.DocumentsRepository
import com.nothomealone.documents.data.DocumentsViewer
import com.nothomealone.documents.data.FamilyDocument
import com.nothomealone.documents.data.isChangedSince
import com.nothomealone.documents.data.isFileNotUsable
import com.nothomealone.documents.data.unsupportedFileId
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
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** What the form opens for. */
sealed interface DocumentFormRequest {
    /** A new document, whose [title] may be typed in the dock already. */
    data class New(
        val title: String = "",
    ) : DocumentFormRequest

    data class Edit(
        val document: FamilyDocument,
    ) : DocumentFormRequest
}

/** Why the last save failed; the form keeps everything. */
enum class DocumentSaveFailure {
    /** The server let go of some of the files meanwhile, so they must be picked again. */
    FilesNotUsable,
    Failed,
}

/**
 * A document's form. Its draft and its files' order are kept in [savedState] and its picked files in [tray], so it goes
 * on where it was after Android ended the app behind the camera. A document someone saved meanwhile is never overwritten
 * without a word: the member's changes move onto the newer one, and [DocumentFormUiState.conflict] asks whose stays.
 */
class DocumentFormViewModel(
    request: DocumentFormRequest,
    tray: String,
    private val savedState: SavedStateHandle,
    private val repository: DocumentsRepository,
    uploadQueue: UploadQueue,
    viewer: Flow<DocumentsViewer>,
) : ViewModel() {
    private val kept = savedState.get<String>(KEPT)?.let { Json.decodeFromString<KeptForm>(it) } ?: keptFormOf(request)
    private val form = MutableStateFlow(FormState(draft = kept.draft, started = kept.started, base = kept.base))
    private val order = MutableStateFlow(kept.order)
    private val savedChannel = Channel<FamilyDocument>(Channel.CONFLATED)

    val files: PickedFiles = PickedFiles(tray, uploadQueue, viewModelScope, order)

    /** The document as saved: the form closes. */
    val saved: Flow<FamilyDocument> = savedChannel.receiveAsFlow()

    val uiState: StateFlow<DocumentFormUiState> =
        combine(form, files.files, uploadQueue.maxFileSize, viewer, ::uiStateOf)
            .stateIn(viewModelScope, SharingStarted.Eagerly, uiStateOf(form.value, files.files.value, null, DocumentsViewer()))

    private val keeping =
        viewModelScope.launch {
            combine(form, order) { state, files -> KeptForm(state.draft, state.started, files, state.keptBase()) }
                .collect { savedState[KEPT] = Json.encodeToString(it) }
        }

    fun onDraftChange(change: DocumentDraft.() -> DocumentDraft) = form.update { it.copy(draft = it.draft.change(), failure = null) }

    /** Add or Save, and "Save mine over it"; with something missing the form says what. */
    fun onSave() {
        val state = form.value
        if (state.saving) return
        if (state.draft.title.isBlank() || !files.sendable) {
            form.update { it.copy(checked = true, conflict = null) }
            return
        }
        form.update { it.copy(saving = true, failure = null) }
        viewModelScope.launch {
            try {
                val content = state.draft.toContent(files.files.value.fileIds)
                withContext(NonCancellable) {
                    val document =
                        if (state.base == null) {
                            repository.add(content)
                        } else {
                            repository.save(state.base.documentId, content, state.base.version)
                        }
                    savedChannel.send(document)
                    forget()
                    files.sent()
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                if (error.isChangedSince() && state.base != null) followSaved(state.base) else failed(error)
            }
        }
    }

    /** The form is given up, the saved version is opened instead, or the member no longer sees the document. */
    fun onDiscard() {
        forget()
        files.discard()
    }

    /** Over, the form leaves none of its title and note in the saved state, which lasts as long as the screen under it. */
    private fun forget() {
        keeping.cancel()
        savedState.remove<String>(KEPT)
    }

    /** Moves the member's changes onto the document saved meanwhile. */
    private suspend fun followSaved(base: KeptBase) {
        try {
            val latest = repository.latest(base.documentId)
            val shown = files.files.value.files
            order.update { it.rebased(shown, base.files, latest.files) }
            form.update {
                val theirs = documentDraftOf(latest)
                it.copy(
                    draft = it.draft.rebased(it.started, theirs),
                    started = theirs,
                    base = keptBaseOf(latest),
                    conflict = latest,
                    saving = false,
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
            form.update { state -> state.copy(saving = false, conflict = null) }
            return
        }
        val failure = if (error.isFileNotUsable()) DocumentSaveFailure.FilesNotUsable else DocumentSaveFailure.Failed
        form.update { it.copy(saving = false, conflict = null, failure = failure) }
        // Gone since: the screen under the form then says so.
        val base = form.value.base
        if (error.isNotFound() && base != null) repository.refreshDocument(base.documentId)
    }

    private fun uiStateOf(
        state: FormState,
        files: FormFiles,
        maxFileSize: Long?,
        viewer: DocumentsViewer,
    ): DocumentFormUiState =
        DocumentFormUiState(
            draft = state.draft,
            isNew = state.base == null,
            files = files,
            typed = !state.draft.isSameAs(state.started),
            checked = state.checked,
            saving = state.saving,
            failure = state.failure,
            conflict = state.conflict,
            maxFileSize = maxFileSize,
            viewer = viewer,
        )

    private companion object {
        const val KEPT = "document-form"
    }
}

/** What the form keeps when Android ends the app. */
@Serializable
private data class KeptForm(
    val draft: DocumentDraft,
    val started: DocumentDraft,
    val order: FormFileOrder,
    /** The document edited; null for a new one. */
    val base: KeptBase?,
)

/** What an edit started from, as the screen's own document moves on with live updates. */
@Serializable
private data class KeptBase(
    val documentId: String,
    val version: Long,
    val files: List<DocumentFile>,
)

private fun keptBaseOf(document: FamilyDocument) = KeptBase(document.summary.id, document.version, document.files)

private fun keptFormOf(request: DocumentFormRequest): KeptForm =
    when (request) {
        is DocumentFormRequest.New -> {
            DocumentDraft(title = request.title).let { KeptForm(it, it, formFileOrderOf(), base = null) }
        }

        is DocumentFormRequest.Edit -> {
            val draft = documentDraftOf(request.document)
            KeptForm(draft, draft, formFileOrderOf(request.document.files), keptBaseOf(request.document))
        }
    }

private data class FormState(
    val draft: DocumentDraft,
    val started: DocumentDraft,
    val base: KeptBase?,
    val checked: Boolean = false,
    val saving: Boolean = false,
    val failure: DocumentSaveFailure? = null,
    val conflict: FamilyDocument? = null,
) {
    /**
     * The base to keep. While [conflict] asks whose version stays, it keeps the version before the saved one, so that
     * after Android ended the app a save is refused and asks again, instead of going over it without a word.
     */
    fun keptBase(): KeptBase? = if (conflict == null) base else base?.copy(version = conflict.version - 1)
}

data class DocumentFormUiState(
    val draft: DocumentDraft,
    val isNew: Boolean,
    val files: FormFiles,
    /** Whether a field was changed; [hasChanges] counts the files too. */
    val typed: Boolean = false,
    /** Whether the member tried to save, after which a missing title or file says so. */
    val checked: Boolean = false,
    val saving: Boolean = false,
    val failure: DocumentSaveFailure? = null,
    /** The document someone saved meanwhile, while the form asks whose version stays. */
    val conflict: FamilyDocument? = null,
    /** The largest file the server takes, once it has refused one. */
    val maxFileSize: Long? = null,
    val viewer: DocumentsViewer = DocumentsViewer(),
) {
    val hasChanges: Boolean get() = typed || files.changed
    val needsTitle: Boolean get() = checked && draft.title.isBlank()
    val needsFile: Boolean get() = checked && files.count == 0
}
