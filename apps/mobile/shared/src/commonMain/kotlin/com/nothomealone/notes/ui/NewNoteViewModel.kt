package com.nothomealone.notes.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.notes.NewNoteRoute
import com.nothomealone.notes.data.NOTE_TITLE_MAX_LENGTH
import com.nothomealone.notes.data.NoteFolder
import com.nothomealone.notes.data.NotesRepository
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn

/** A new note or checklist (design 8.3), as [route] opens it: its [draft], and the [folders] it can go in. */
class NewNoteViewModel(
    route: NewNoteRoute,
    /** The title a checklist with none is made with, "Checklist" in the member's language. */
    checklistTitle: String,
    repository: NotesRepository,
) : ViewModel() {
    val draft: NewNoteDraft =
        NewNoteDraft(
            repository = repository,
            folderId = route.folderId,
            checklistTitle = checklistTitle,
            scope = viewModelScope,
            isChecklist = route.checklist,
            initialTitle = route.title.orEmpty().take(NOTE_TITLE_MAX_LENGTH),
        )

    val folders: StateFlow<List<NoteFolder>> =
        repository.folders
            .map { (it as? LoadState.Content)?.data.orEmpty() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), emptyList())

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}
