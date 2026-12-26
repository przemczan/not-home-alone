package com.nothomealone.notes.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.notes.data.NoteFolder
import com.nothomealone.notes.data.NoteSummary
import com.nothomealone.notes.data.NotesPermissions
import com.nothomealone.notes.data.NotesPlace
import com.nothomealone.notes.data.NotesRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn

/**
 * The notes of one [place], and the member's folders for the chips and for filing a note. Its [changes] are the notes'
 * actions and the folders'.
 */
class NotesListViewModel(
    val place: NotesPlace,
    private val repository: NotesRepository,
    membersRepository: MembersRepository,
    permissions: Flow<NotesPermissions>,
) : ViewModel() {
    val changes: NoteChanges = NoteChanges(repository, viewModelScope)

    val uiState: StateFlow<NotesListUiState> =
        combine(
            repository.notes(place),
            repository.folders,
            permissions,
            membersRepository.members,
        ) { notes, folders, notesPermissions, members ->
            NotesListUiState(
                notes = notes,
                folders = folders,
                permissions = notesPermissions,
                members = (members as? LoadState.Content)?.data.orEmpty(),
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), NotesListUiState())

    /** Pull to refresh and "Try again": the notes and the folders' counts. */
    suspend fun refresh() {
        repository.refreshNotes(place)
        repository.refreshFolders()
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class NotesListUiState(
    val notes: LoadState<List<NoteSummary>> = LoadState.Loading,
    val folders: LoadState<List<NoteFolder>> = LoadState.Loading,
    val permissions: NotesPermissions = NotesPermissions.None,
    /** Whom an assistant that made a note acted as; none until they load. */
    val members: List<Member> = emptyList(),
) {
    /** The notes as loaded; null until they load, or when they couldn't. */
    val loadedNotes: List<NoteSummary>? get() = (notes as? LoadState.Content)?.data

    /** The member's folders as loaded; none until they load, or when they couldn't. */
    val loadedFolders: List<NoteFolder> get() = (folders as? LoadState.Content)?.data.orEmpty()

    /** The folder [place] names, once the folders loaded; null for any other place or a folder that's gone. */
    fun folderOf(place: NotesPlace): NoteFolder? {
        val folderId = (place as? NotesPlace.Folder)?.folderId ?: return null
        return loadedFolders.find { it.id == folderId }
    }

    /** Whether the folders loaded without [place]'s folder: it was deleted, here or on another device. */
    fun folderGone(place: NotesPlace): Boolean = place is NotesPlace.Folder && folders is LoadState.Content && folderOf(place) == null
}
