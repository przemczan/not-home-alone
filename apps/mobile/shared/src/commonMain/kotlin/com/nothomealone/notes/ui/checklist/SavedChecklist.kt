package com.nothomealone.notes.ui.checklist

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.notes.data.CHECKLIST_MAX_INDENT
import com.nothomealone.notes.data.ChecklistItem
import com.nothomealone.notes.data.NotesRepository
import com.nothomealone.notes.ui.notesFailureText
import com.nothomealone.resources.Res
import com.nothomealone.resources.notes_filing_undo
import com.nothomealone.resources.notes_mobile_checklist_deleted
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.SnackbarResult
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull
import org.jetbrains.compose.resources.getString
import kotlin.time.Duration.Companion.seconds

/**
 * A saved note's checklist: its items and each change, saved on its own outside the version check
 * (docs/notes/spec.md, Editing at the same time).
 *
 * Each change is sent at once in [scope], in the order the member made them, and shows in [items] straight
 * away until the checklist loads again with it, so a tick never flickers back while the server answers. A
 * change that fails goes back to what the server has and comes out of [failures], for a snackbar: show them
 * with [ChecklistNotices].
 */
@Stable
class SavedChecklist(
    private val noteId: String,
    private val repository: NotesRepository,
    private val scope: CoroutineScope,
) {
    private val local = MutableStateFlow(LocalChanges())
    private val failureChannel = Channel<Exception>(Channel.BUFFERED)
    private val deletionChannel = Channel<DeletedItem>(Channel.BUFFERED)

    // One change at a time, so an item added after another, or a move after an add, lands where it was meant to.
    private val sending = Mutex()
    private var nextToken = 0L

    /** The note's items in their order, with the changes not loaded back yet already made. */
    val items: Flow<LoadState<List<ChecklistItem>>> =
        combine(repository.checklist(noteId), local) { state, changes -> state.mapContent(changes::applyTo) }

    /** Each change the server refused or couldn't be reached for; [notesFailureText] says which. */
    val failures: Flow<Exception> = failureChannel.receiveAsFlow()

    /** Each item deleted, for a snackbar whose Undo calls [undoDelete]. */
    val deletions: Flow<DeletedItem> = deletionChannel.receiveAsFlow()

    /** Loads the checklist again, after it failed to load. */
    fun retry() {
        scope.launch {
            try {
                repository.refreshChecklist(noteId)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                // The checklist's own state shows the failure again.
            }
        }
    }

    fun setTicked(
        item: ChecklistItem,
        ticked: Boolean,
    ) {
        if (item.ticked == ticked) return
        changeItem(item.id, LocalEdit(ticked = ticked)) { repository.tickChecklistItem(noteId, item.id, ticked) }
    }

    /** Saves [typed] as [item]'s text, trimmed; unchanged or emptied sends nothing. */
    fun changeText(
        item: ChecklistItem,
        typed: String,
    ) {
        val change = textEdit(item.text, typed) as? TextEdit.Change ?: return
        changeItem(item.id, LocalEdit(text = change.text)) { repository.changeChecklistItem(noteId, item.id, text = change.text) }
    }

    /** Sets [item]'s indent, within 0 to [CHECKLIST_MAX_INDENT]. */
    fun setIndent(
        item: ChecklistItem,
        indent: Int,
    ) {
        val level = indent.coerceIn(0, CHECKLIST_MAX_INDENT)
        if (level == item.indent) return
        changeItem(item.id, LocalEdit(indent = level)) { repository.changeChecklistItem(noteId, item.id, indent = level) }
    }

    /** Moves [item] after [afterItemId], or first when null; [moveUpPlace] and [moveDownPlace] work it out. */
    fun move(
        item: ChecklistItem,
        afterItemId: String?,
    ) {
        val made = LocalMove(item.id, afterItemId, token = ++nextToken)
        // The item's newest move takes the place of one still on its way, after the other items' moves.
        local.update { changes -> changes.copy(moves = changes.moves.filterNot { it.itemId == item.id } + made) }
        send(
            settled = made::matches,
            done = { local.update { it.copy(moves = it.moves - made) } },
        ) { repository.moveChecklistItem(noteId, item.id, afterItemId) }
    }

    /** Deletes [item], which stands after [afterItemId], or first when null: Undo puts it back there. */
    fun delete(
        item: ChecklistItem,
        afterItemId: String?,
    ) {
        local.update { it.copy(deleted = it.deleted + item.id) }
        send(
            settled = { items -> items.none { it.id == item.id } },
            done = { local.update { it.copy(deleted = it.deleted - item.id) } },
        ) {
            repository.deleteChecklistItem(noteId, item.id)
            deletionChannel.send(DeletedItem(item, afterItemId))
        }
    }

    /** Adds a deleted item again where it was, ticked by the member if it was ticked. */
    fun undoDelete(deleted: DeletedItem) =
        add(
            typed = deleted.item.text,
            indent = deleted.item.indent,
            afterItemId = deleted.afterItemId,
            onAdded = { added ->
                // An add with no item before it goes last.
                if (deleted.afterItemId == null) move(added, afterItemId = null)
                if (deleted.item.ticked) setTicked(added, ticked = true)
            },
        )

    /**
     * Adds an item of [typed] text, trimmed, at [indent] after [afterItemId], or last when null; empty text
     * adds nothing. [onAdded] follows with the item made, [onFailed] if it wasn't.
     */
    fun add(
        typed: String,
        indent: Int,
        afterItemId: String?,
        onAdded: (ChecklistItem) -> Unit = {},
        onFailed: () -> Unit = {},
    ) {
        val text = newItemText(typed) ?: return
        val level = indent.coerceIn(0, CHECKLIST_MAX_INDENT)
        scope.launch {
            val added =
                try {
                    sending.withLock { repository.addChecklistItem(noteId, text, level, afterItemId) }
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (exception: Exception) {
                    onFailed()
                    failureChannel.send(exception)
                    return@launch
                }
            local.update { it.copy(added = it.added + LocalAdd(added, afterItemId)) }
            onAdded(added)
            settle { items -> items.any { it.id == added.id } }
            local.update { changes -> changes.copy(added = changes.added.filterNot { it.item.id == added.id }) }
        }
    }

    /** Makes a change to one item: shown at once as [edit], sent by [action], and put back if it fails. */
    private fun changeItem(
        itemId: String,
        edit: LocalEdit,
        action: suspend () -> Unit,
    ) {
        val token = ++nextToken
        val made = edit.copy(token = token)
        local.update { changes ->
            // Merged into a change of the same item still on its way, so both show.
            val merged = changes.edits[itemId]?.let { it.merge(made) } ?: made
            changes.copy(edits = changes.edits + (itemId to merged))
        }
        send(
            settled = { items -> items.firstOrNull { it.id == itemId }?.let(made::matches) ?: true },
            done = {
                local.update { changes ->
                    if (changes.edits[itemId]?.token ==
                        token
                    ) {
                        changes.copy(edits = changes.edits - itemId)
                    } else {
                        changes
                    }
                }
            },
            failed = { local.update { it.copy(edits = it.edits - itemId) } },
            action = action,
        )
    }

    /**
     * Sends [action] in turn. Once sent, waits for the checklist to load back [settled], then calls [done];
     * a failure calls [failed] and [done] and comes out of [failures].
     */
    private fun send(
        settled: (List<ChecklistItem>) -> Boolean,
        done: () -> Unit = {},
        failed: () -> Unit = {},
        action: suspend () -> Unit,
    ) {
        scope.launch {
            try {
                sending.withLock { action() }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                failed()
                done()
                failureChannel.send(exception)
                return@launch
            }
            settle(settled)
            done()
        }
    }

    // Each change invalidates the checklist, which loads again; past the timeout the loaded list wins anyway.
    private suspend fun settle(settled: (List<ChecklistItem>) -> Boolean) {
        withTimeoutOrNull(SETTLE_TIMEOUT) {
            repository.checklist(noteId).first { state -> state is LoadState.Content && settled(state.data) }
        }
    }

    private companion object {
        val SETTLE_TIMEOUT = 10.seconds
    }
}

/** Says on [snackbar] that an item of [checklist] was deleted, with Undo, and why a change failed. */
@Composable
fun ChecklistNotices(
    checklist: SavedChecklist,
    snackbar: SnackbarHostState,
) {
    LaunchedEffect(checklist, snackbar) {
        checklist.failures.collect { cause -> launch { snackbar.show(getString(notesFailureText(cause))) } }
    }
    LaunchedEffect(checklist, snackbar) {
        checklist.deletions.collect { deleted ->
            launch {
                val message = getString(Res.string.notes_mobile_checklist_deleted, deleted.item.text)
                val result = snackbar.show(message, actionLabel = getString(Res.string.notes_filing_undo))
                if (result == SnackbarResult.ActionPerformed) checklist.undoDelete(deleted)
            }
        }
    }
}

/** An item deleted and the one it stood after, null for the first. */
data class DeletedItem(
    val item: ChecklistItem,
    val afterItemId: String?,
)

/** A change to an item sent but not loaded back yet; null leaves that part as loaded. */
private data class LocalEdit(
    val ticked: Boolean? = null,
    val text: String? = null,
    val indent: Int? = null,
    val token: Long = 0,
) {
    fun merge(newer: LocalEdit) =
        LocalEdit(
            ticked = newer.ticked ?: ticked,
            text = newer.text ?: text,
            indent = newer.indent ?: indent,
            token = newer.token,
        )

    fun applyTo(item: ChecklistItem) =
        item.copy(
            text = text ?: item.text,
            indent = indent ?: item.indent,
            // Who ticked shows once loaded; until then any member's id marks it ticked.
            tickedBy =
                when (ticked) {
                    null -> item.tickedBy
                    true -> item.tickedBy ?: LOCAL_TICK
                    false -> null
                },
        )

    fun matches(item: ChecklistItem) =
        (ticked == null || item.ticked == ticked) && (text == null || item.text == text) && (indent == null || item.indent == indent)
}

/** The member ticked it here; the server's answer names them. */
private const val LOCAL_TICK = ""

private data class LocalAdd(
    val item: ChecklistItem,
    val afterItemId: String?,
)

/** [itemId] moved after [afterItemId], or first when null, but not loaded back yet; [token] tells its moves apart. */
private data class LocalMove(
    val itemId: String,
    val afterItemId: String?,
    val token: Long,
) {
    /** Whether [items] have the move, or no longer have what it is about. */
    fun matches(items: List<ChecklistItem>): Boolean {
        val index = items.indexOfFirst { it.id == itemId }
        val gone = index < 0 || (afterItemId != null && items.none { it.id == afterItemId })
        return gone || items.getOrNull(index - 1)?.id == afterItemId
    }

    fun applyTo(items: List<ChecklistItem>): List<ChecklistItem> =
        if (matches(items)) items else moveTo(items, items.indexOfFirst { it.id == itemId }, MovePlace(afterItemId)) { it.id }
}

private data class LocalChanges(
    val edits: Map<String, LocalEdit> = emptyMap(),
    val deleted: Set<String> = emptySet(),
    val added: List<LocalAdd> = emptyList(),
    val moves: List<LocalMove> = emptyList(),
) {
    fun applyTo(loaded: List<ChecklistItem>): List<ChecklistItem> {
        if (edits.isEmpty() && deleted.isEmpty() && added.isEmpty() && moves.isEmpty()) return loaded
        val items = loaded.toMutableList()
        added.filter { add -> loaded.none { it.id == add.item.id } }.forEach { add ->
            val after = items.indexOfFirst { it.id == add.afterItemId }
            items.add(if (add.afterItemId == null || after < 0) items.size else after + 1, add.item)
        }
        val inOrder = moves.fold(items.toList()) { moved, move -> move.applyTo(moved) }
        return inOrder.filterNot { it.id in deleted }.map { item -> edits[item.id]?.applyTo(item) ?: item }
    }
}
