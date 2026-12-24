package com.nothomealone.documents.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.documents.data.DocumentCategory
import com.nothomealone.documents.data.DocumentSummary
import com.nothomealone.documents.data.DocumentsRepository
import com.nothomealone.documents.data.DocumentsViewer
import com.nothomealone.documents.data.onlyInSight
import com.nothomealone.documents.ui.form.DOCUMENT_FORM_TRAYS
import com.nothomealone.files.upload.UploadQueue
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlin.time.Duration.Companion.milliseconds

/** What the dock's field found on the server, for the text typed last. */
sealed interface FoundDocuments {
    data object Searching : FoundDocuments

    data class Found(
        val documents: List<DocumentSummary>,
    ) : FoundDocuments

    data object Failed : FoundDocuments
}

/** The Documents screen: every document the member sees, the category picked, and what the field finds on the server. */
@OptIn(ExperimentalCoroutinesApi::class)
class DocumentsViewModel(
    private val repository: DocumentsRepository,
    private val uploadQueue: UploadQueue,
    viewer: Flow<DocumentsViewer>,
) : ViewModel() {
    private val category = MutableStateFlow<DocumentCategory?>(null)
    private val typed = MutableStateFlow("")
    private val deletedChannel = Channel<String>(Channel.CONFLATED)

    /** The title of a document deleted on its own screen, for the list under it to say once it shows again. */
    val deleted: Flow<String> = deletedChannel.receiveAsFlow()

    /** A newer text cancels the search for the one before it. */
    private val found: Flow<FoundDocuments> =
        typed.flatMapLatest { text ->
            flow {
                emit(FoundDocuments.Searching)
                if (text.isEmpty()) return@flow
                delay(TYPING_PAUSE)
                emit(search(text))
            }
        }

    val uiState: StateFlow<DocumentsUiState> =
        combine(repository.documents.map { it.onlyInSight() }, category, found, viewer) { loaded, picked, foundNow, current ->
            DocumentsUiState(loaded = loaded, category = picked, found = foundNow.stillSeen(loaded), viewer = current)
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), DocumentsUiState())

    init {
        viewModelScope.launch { repository.deleted.collect(deletedChannel::send) }
    }

    /** Null shows every category. */
    fun onCategoryChange(picked: DocumentCategory?) {
        category.value = picked
    }

    /** Searches for what the field has now. */
    fun onFind(text: String) {
        typed.value = text.trim()
    }

    suspend fun refresh() = repository.refreshDocuments()

    /** Lets go of the files of forms nobody will go on with, but for the form open now, whose tray is [openForm]. */
    fun discardForms(openForm: String?) {
        viewModelScope.launch { uploadQueue.discardTrays(DOCUMENT_FORM_TRAYS, except = openForm) }
    }

    private suspend fun search(text: String): FoundDocuments =
        try {
            FoundDocuments.Found(repository.search(text))
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            FoundDocuments.Failed
        }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
        val TYPING_PAUSE = 250.milliseconds
    }
}

/** Only what the list still has, as it has it: a document hidden or deleted since the search goes from here too. */
private fun FoundDocuments.stillSeen(loaded: LoadState<List<DocumentSummary>>): FoundDocuments {
    if (this !is FoundDocuments.Found) return this
    val seen = (loaded as? LoadState.Content)?.data.orEmpty().associateBy { it.id }
    return FoundDocuments.Found(documents.mapNotNull { seen[it.id] })
}

data class DocumentsUiState(
    val loaded: LoadState<List<DocumentSummary>> = LoadState.Loading,
    val category: DocumentCategory? = null,
    val found: FoundDocuments = FoundDocuments.Searching,
    val viewer: DocumentsViewer = DocumentsViewer(),
) {
    /** Every document the member sees, whichever the category. */
    val all: List<DocumentSummary> get() = (loaded as? LoadState.Content)?.data.orEmpty()

    /** Those of the category picked. */
    val shown: List<DocumentSummary> get() = if (category == null) all else all.filter { it.category == category }
}
