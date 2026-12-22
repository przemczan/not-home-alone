package com.nothomealone.notes.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.notes.NewNoteRoute
import com.nothomealone.notes.data.NOTE_TITLE_MAX_LENGTH
import com.nothomealone.notes.data.NotesRepository
import com.nothomealone.notes.ui.checklist.DraftChecklist

/** A new note or checklist (design 8.3), as [route] opens it: its [draft], kept until it has content. */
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
            checklist = if (route.checklist) DraftChecklist() else null,
            initialTitle = route.title.orEmpty().take(NOTE_TITLE_MAX_LENGTH),
        )
}
