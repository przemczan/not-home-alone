package com.nothomealone.notes.ui.history

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.notes.data.Note
import com.nothomealone.notes.data.NoteVersion
import com.nothomealone.notes.data.NoteVersionSummary
import com.nothomealone.notes.data.NotesPermissions
import com.nothomealone.notes.data.NotesRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/**
 * A note's version history (design 8.5): the note, for its title and whether the member may restore, its
 * last 20 versions, and the members who saved them. Live events load the versions again on their own, so a
 * save elsewhere shows here as it happens. [restore] restores one, adding a new version; a failure comes
 * out of [failures] for the screen's snackbar.
 */
class NoteHistoryViewModel(
    val noteId: String,
    private val repository: NotesRepository,
    membersRepository: MembersRepository,
    permissions: Flow<NotesPermissions>,
) : ViewModel() {
    private val restoring = MutableStateFlow(false)
    private val failuresChannel = Channel<Exception>(Channel.BUFFERED)

    /** Why a restore failed: the server refused it, or couldn't be reached. */
    val failures: Flow<Exception> = failuresChannel.receiveAsFlow()

    val uiState: StateFlow<NoteHistoryUiState> =
        combine(
            repository.note(noteId),
            repository.versions(noteId),
            membersRepository.members.map { (it as? LoadState.Content)?.data.orEmpty() },
            permissions,
            restoring,
        ) { note, versions, members, notesPermissions, isRestoring ->
            NoteHistoryUiState(
                note = note,
                versions = versions,
                members = members,
                permissions = notesPermissions,
                restoring = isRestoring,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), NoteHistoryUiState())

    /** One version, whole, for its sheet; one dropped from the history since fails as not found. */
    fun version(versionId: String): Flow<LoadState<NoteVersion>> = repository.version(noteId, versionId)

    /** "Try again" on the history: the note and its versions. */
    suspend fun refresh() {
        repository.refreshNote(noteId)
        repository.refreshVersions(noteId)
    }

    /**
     * The dialog's "Restore": restores [versionId] as the note's newest version, then calls [onRestored], so
     * the screen goes back to the note. One restore at a time; a failure goes to [failures].
     */
    fun restore(
        versionId: String,
        onRestored: () -> Unit,
    ) {
        if (restoring.value) return
        restoring.value = true
        viewModelScope.launch {
            try {
                repository.restoreNoteVersion(noteId, versionId)
                onRestored()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                failuresChannel.send(exception)
            } finally {
                restoring.value = false
            }
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/** What the history screen shows: the note, its versions newest first, who saved them, and what the member may do. */
data class NoteHistoryUiState(
    val note: LoadState<Note> = LoadState.Loading,
    val versions: LoadState<List<NoteVersionSummary>> = LoadState.Loading,
    val members: List<Member> = emptyList(),
    val permissions: NotesPermissions = NotesPermissions.None,
    /** A restore is on its way to the server: Restore waits for it. */
    val restoring: Boolean = false,
) {
    /** The note as loaded; null until it loads, or when it couldn't. */
    val loadedNote: Note? get() = (note as? LoadState.Content)?.data

    /** The newest version, which is the note as it is now: it has the Current badge and no Restore. */
    val currentVersionId: String? get() = (versions as? LoadState.Content)?.data?.firstOrNull()?.id

    /** Restore shows for [version] when the member may restore this note and it isn't the current version. */
    fun mayRestore(version: NoteVersionSummary): Boolean {
        val loaded = loadedNote ?: return false
        return version.id != currentVersionId && permissions.canRestore(loaded)
    }
}
