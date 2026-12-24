package com.nothomealone.documents.ui.today

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.documents.data.DocumentsRepository
import com.nothomealone.documents.data.DocumentsViewer
import com.nothomealone.documents.data.ExpiringSoon
import com.nothomealone.documents.data.onlyInSight
import com.nothomealone.modules.TodaySectionState
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalDate

/** Documents' part of Today: those the member sees that expire soon or expired within the last month, as the server picks them. */
class DocumentsTodayViewModel(
    private val repository: DocumentsRepository,
    viewer: Flow<DocumentsViewer>,
) : ViewModel() {
    /** The day the documents were last listed on. */
    private var listedOn: LocalDate? = null

    val uiState: StateFlow<DocumentsTodayUiState> =
        combine(repository.expiringSoon.map { it.onlyInSight() }, viewer.onEach { onDay(it.today) }, ::DocumentsTodayUiState)
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), DocumentsTodayUiState())

    /** Today's "Try again". */
    suspend fun refresh() = repository.refreshExpiringSoon()

    /** The server lists them by the day, so a new one lists them again, also when midnight passed in the background. */
    private fun onDay(today: LocalDate?) {
        if (today == null || today == listedOn) return
        if (listedOn != null) viewModelScope.launch { refresh() }
        listedOn = today
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class DocumentsTodayUiState(
    val loaded: LoadState<ExpiringSoon> = LoadState.Loading,
    val viewer: DocumentsViewer = DocumentsViewer(),
) {
    /** What to list; null offline, as documents need a connection, and while there is nothing to list. */
    val shown: ExpiringSoon?
        get() =
            (loaded as? LoadState.Content)
                ?.data
                ?.takeIf { it.documents.isNotEmpty() && !viewer.offline && viewer.today != null }

    /** How the section stands on Today. */
    val sectionState: TodaySectionState
        get() =
            when {
                viewer.offline || loaded is LoadState.Error -> TodaySectionState.Failed
                loaded !is LoadState.Content || viewer.today == null -> TodaySectionState.Loading
                loaded.staleError != null -> TodaySectionState.Failed
                loaded.data.documents.isEmpty() -> TodaySectionState.Empty
                else -> TodaySectionState.Shown
            }
}
