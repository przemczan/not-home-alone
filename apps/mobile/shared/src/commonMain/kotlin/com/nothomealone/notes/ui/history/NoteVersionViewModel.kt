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
import com.nothomealone.notes.ui.CarriedNotices
import com.nothomealone.notes.ui.NotesNotice
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/**
 * One version of a note, with the note as it is now, to mark what differs. [restore] brings it back at once; the screen
 * it goes back to says so, with Undo.
 */
class NoteVersionViewModel(
    private val noteId: String,
    private val versionId: String,
    private val repository: NotesRepository,
    membersRepository: MembersRepository,
    permissions: Flow<NotesPermissions>,
    private val carriedNotices: CarriedNotices,
) : ViewModel() {
    private val restoring = MutableStateFlow(false)
    private val failuresChannel = Channel<Exception>(Channel.BUFFERED)

    /** Why a restore failed: the server refused it, or couldn't be reached. */
    val failures: Flow<Exception> = failuresChannel.receiveAsFlow()

    val uiState: StateFlow<NoteVersionUiState> =
        combine(
            repository.note(noteId),
            repository.versions(noteId),
            repository.version(noteId, versionId),
            membersRepository.members,
            permissions,
        ) { note, versions, version, members, notesPermissions ->
            NoteVersionUiState(
                versionId = versionId,
                note = note,
                versions = versions,
                version = version,
                members = (members as? LoadState.Content)?.data.orEmpty(),
                permissions = notesPermissions,
            )
        }.combine(restoring) { state, isRestoring -> state.copy(restoring = isRestoring) }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), NoteVersionUiState(versionId))

    /** "Try again", and pull to refresh. */
    suspend fun refresh() {
        repository.refreshNote(noteId)
        repository.refreshVersions(noteId)
        repository.refreshVersion(noteId, versionId)
    }

    /**
     * Restores the version, saved [savedAt] as the member reads it, then calls [onRestored]. One restore at a time; a
     * failure goes to [failures].
     */
    fun restore(
        savedAt: String,
        onRestored: () -> Unit,
    ) {
        if (restoring.value) return
        restoring.value = true
        viewModelScope.launch {
            try {
                val undoVersionId = currentVersionId()
                repository.restoreNoteVersion(noteId, versionId)
                carriedNotices.carry(NotesNotice.Restored(noteId, savedAt, undoVersionId))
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

    /** Read again, so Undo brings back a save made elsewhere since the history loaded. */
    private suspend fun currentVersionId(): String {
        repository.refreshVersions(noteId)
        return repository
            .versions(noteId)
            .filterIsInstance<LoadState.Content<List<NoteVersionSummary>>>()
            .first()
            .data
            .first()
            .id
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class NoteVersionUiState(
    val versionId: String,
    val note: LoadState<Note> = LoadState.Loading,
    val versions: LoadState<List<NoteVersionSummary>> = LoadState.Loading,
    val version: LoadState<NoteVersion> = LoadState.Loading,
    /** Every member, removed ones too. */
    val members: List<Member> = emptyList(),
    val permissions: NotesPermissions = NotesPermissions.None,
    /** A restore is on its way to the server. */
    val restoring: Boolean = false,
) {
    val loadedNote: Note? get() = (note as? LoadState.Content)?.data

    /** The version once the note and the history loaded too: they say what differs, and whether it may be restored. */
    val shown: LoadState<NoteVersion> get() = note.notLoaded() ?: versions.notLoaded() ?: version

    /** What the history says of the version, there before the version itself loads. */
    val summary: NoteVersionSummary?
        get() = (versions as? LoadState.Content)?.data?.find { it.id == versionId } ?: (version as? LoadState.Content)?.data?.summary

    /** It is the note as it is now: the newest version. */
    val isCurrent: Boolean get() = (versions as? LoadState.Content)?.data?.firstOrNull()?.id == versionId

    val mayRestore: Boolean get() = !isCurrent && loadedNote?.let(permissions::canRestore) == true
}

private fun LoadState<*>.notLoaded(): LoadState<Nothing>? =
    when (this) {
        is LoadState.Content -> null
        is LoadState.Error -> this
        LoadState.Loading -> LoadState.Loading
    }
