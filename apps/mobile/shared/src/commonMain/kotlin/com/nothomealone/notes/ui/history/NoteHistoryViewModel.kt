package com.nothomealone.notes.ui.history

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.notes.data.NoteVersionSummary
import com.nothomealone.notes.data.NotesPermissions
import com.nothomealone.notes.data.NotesRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn

/**
 * A note's history, as its panel shows it: its last 20 versions and the members who saved them. Live events load the
 * versions again on their own, so a save elsewhere shows as it happens.
 */
class NoteHistoryViewModel(
    private val noteId: String,
    private val repository: NotesRepository,
    membersRepository: MembersRepository,
    permissions: Flow<NotesPermissions>,
) : ViewModel() {
    val uiState: StateFlow<NoteHistoryUiState> =
        combine(repository.versions(noteId), membersRepository.members, permissions) { versions, members, notesPermissions ->
            NoteHistoryUiState(
                versions = versions,
                members = (members as? LoadState.Content)?.data.orEmpty(),
                viewerId = notesPermissions.memberId,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), NoteHistoryUiState())

    /** "Try again" on the history. */
    suspend fun refresh() = repository.refreshVersions(noteId)

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class NoteHistoryUiState(
    /** Newest first: the first is the note as it is now. */
    val versions: LoadState<List<NoteVersionSummary>> = LoadState.Loading,
    /** Every member, removed ones too. */
    val members: List<Member> = emptyList(),
    val viewerId: String? = null,
)
