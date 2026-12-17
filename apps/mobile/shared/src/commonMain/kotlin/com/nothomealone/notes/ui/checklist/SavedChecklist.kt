package com.nothomealone.notes.ui.checklist

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.notes.data.CHECKLIST_MAX_INDENT
import com.nothomealone.notes.data.ChecklistItem
import com.nothomealone.notes.data.NotesRepository
import com.nothomealone.notes.ui.notesFailureText
import com.nothomealone.ui.components.SnackbarHostState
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
 * with [ChecklistNotices]. It also holds which item's text is being edited and where a new item is typed,
 * for [ChecklistSection].
 */
@Stable
class SavedChecklist(
    private val noteId: String,
    private val repository: NotesRepository,
    private val scope: CoroutineScope,
) {
    private val local = MutableStateFlow(LocalChanges())
    private val failureChannel = Channel<Exception>(Channel.BUFFERED)

    // One change at a time, so an item added after another, or a move after an add, lands where it was meant to.
    private val sending = Mutex()
    private var nextToken = 0L

    // The items deleted here, so an input that goes with its item saves nothing.
    private val deletedIds = mutableSetOf<String>()

    private var nextInsertionSession = 0

    // What was typed in the input under an item as the member left it while its last add was on its way: it is
    // added once that one is, after it.
    private var leftWhileAdding: LeftInsertion? = null

    /** The note's items in their order, with the changes not loaded back yet already made. */
    val items: Flow<LoadState<List<ChecklistItem>>> =
        combine(repository.checklist(noteId), local) { state, changes -> state.mapContent(changes::applyTo) }

    /** Each change the server refused or couldn't be reached for; [notesFailureText] says which. */
    val failures: Flow<Exception> = failureChannel.receiveAsFlow()

    /** Whether "Add an item" shows though the note has no items yet, after [startAdding]. */
    internal var started: Boolean by mutableStateOf(false)
        private set

    /** Grows with each [startAdding], so "Add an item" takes the focus again. */
    internal var addFocusRequest: Int by mutableIntStateOf(0)
        private set

    /** The item whose text is being edited in place; one at a time. */
    internal var editingItemId: String? by mutableStateOf(null)
        private set

    /** The input for a new item under an item, as Enter in that item opens it. */
    internal var insertion: Insertion? by mutableStateOf(null)
        private set

    /** Shows the "Add an item" input focused, as the note's "Add checklist" does when it has no items. */
    fun startAdding() {
        started = true
        addFocusRequest++
    }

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
    ) = send(settled = { true }) { repository.moveChecklistItem(noteId, item.id, afterItemId) }

    fun delete(item: ChecklistItem) {
        if (editingItemId == item.id) editingItemId = null
        if (insertion?.afterItemId == item.id) insertion = null
        deletedIds += item.id
        local.update { it.copy(deleted = it.deleted + item.id) }
        send(
            settled = { items -> items.none { it.id == item.id } },
            done = { local.update { it.copy(deleted = it.deleted - item.id) } },
            failed = { deletedIds -= item.id },
        ) { repository.deleteChecklistItem(noteId, item.id) }
    }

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

    /** Tapping an item's text: it turns into an input, focused. */
    internal fun startEditing(itemId: String) {
        editingItemId = itemId
    }

    /**
     * Leaving [item]'s input, as it loses the focus or goes as another item is edited: what was typed is
     * saved, and the item shows as text again.
     */
    internal fun finishEditing(
        item: ChecklistItem,
        typed: String,
    ) {
        if (editingItemId == item.id) editingItemId = null
        // Backspace deleted it already.
        if (item.id in deletedIds) return
        changeText(item, typed)
    }

    /** Enter in [item]'s input: it closes, saving what was typed, and an input for a new item opens under it at its indent. */
    internal fun addBelow(item: ChecklistItem) {
        if (editingItemId == item.id) editingItemId = null
        insertion = Insertion(session = ++nextInsertionSession, afterItemId = item.id, indent = item.indent)
    }

    /** Backspace in [item]'s emptied input: deletes it, and [focusItemId]'s text takes the focus. */
    internal fun deleteEmpty(
        item: ChecklistItem,
        focusItemId: String?,
    ) {
        delete(item)
        editingItemId = focusItemId
    }

    /**
     * Enter in the input under an item: adds [typed] there and keeps the input, under the item added, for
     * the next; empty, it closes. A second Enter before the first is answered is left for the member to
     * send again, as the item it would follow isn't made yet.
     */
    internal fun submitInsertion(
        typed: String,
        indent: Int,
        onSent: () -> Unit,
        onFailed: () -> Unit,
    ) {
        val open = insertion ?: return
        if (open.adding) return
        if (newItemText(typed) == null) {
            insertion = null
            return
        }
        insertion = open.copy(adding = true)
        onSent()
        add(
            typed = typed,
            indent = indent,
            afterItemId = open.afterItemId,
            onAdded = { added ->
                if (insertion?.session == open.session) insertion = open.copy(afterItemId = added.id, indent = indent)
                addLeft(open.session, afterItemId = added.id)
            },
            onFailed = {
                if (insertion?.session == open.session) insertion = open
                addLeft(open.session, afterItemId = open.afterItemId)
                onFailed()
            },
        )
    }

    private fun addLeft(
        session: Int,
        afterItemId: String,
    ) {
        val left = leftWhileAdding?.takeIf { it.session == session } ?: return
        leftWhileAdding = null
        add(left.typed, left.indent, afterItemId)
    }

    /** Leaving the input under an item: what was typed is added, after the item still being added if any, and the input closes. */
    internal fun leaveInsertion(
        typed: String,
        indent: Int,
    ) {
        val open = insertion ?: return
        insertion = null
        if (open.adding) {
            leftWhileAdding = LeftInsertion(open.session, typed, indent)
        } else {
            add(typed, indent, open.afterItemId)
        }
    }

    /** Backspace in the empty input under an item: it closes, and that item's text takes the focus. */
    internal fun closeInsertion() {
        val open = insertion ?: return
        insertion = null
        editingItemId = open.afterItemId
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

/**
 * Shows each of [checklist]'s failed changes on [snackbar], as the notes' other changes do: the web's
 * "That didn't work. Try again." for a refusal, else that the server couldn't be reached.
 */
@Composable
fun ChecklistNotices(
    checklist: SavedChecklist,
    snackbar: SnackbarHostState,
) {
    LaunchedEffect(checklist, snackbar) {
        checklist.failures.collect { cause -> launch { snackbar.show(getString(notesFailureText(cause))) } }
    }
}

/** The input for a new item under [afterItemId], as Enter there opens it; [session] names it while it moves down. */
internal data class Insertion(
    val session: Int,
    val afterItemId: String,
    val indent: Int,
    /** An add is on its way: Enter waits for it. */
    val adding: Boolean = false,
)

private data class LeftInsertion(
    val session: Int,
    val typed: String,
    val indent: Int,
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

private data class LocalChanges(
    val edits: Map<String, LocalEdit> = emptyMap(),
    val deleted: Set<String> = emptySet(),
    val added: List<LocalAdd> = emptyList(),
) {
    fun applyTo(loaded: List<ChecklistItem>): List<ChecklistItem> {
        if (edits.isEmpty() && deleted.isEmpty() && added.isEmpty()) return loaded
        val items = loaded.toMutableList()
        added.filter { add -> loaded.none { it.id == add.item.id } }.forEach { add ->
            val after = items.indexOfFirst { it.id == add.afterItemId }
            items.add(if (add.afterItemId == null || after < 0) items.size else after + 1, add.item)
        }
        return items.filterNot { it.id in deleted }.map { item -> edits[item.id]?.applyTo(item) ?: item }
    }
}
