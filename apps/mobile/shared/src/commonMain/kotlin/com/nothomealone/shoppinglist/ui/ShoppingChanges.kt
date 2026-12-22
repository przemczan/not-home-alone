package com.nothomealone.shoppinglist.ui

import com.nothomealone.di.AppScope
import com.nothomealone.resources.Res
import com.nothomealone.resources.shopping_list_history_screen_is_favourite
import com.nothomealone.resources.shopping_list_history_screen_not_favourite
import com.nothomealone.resources.shopping_list_list_options_archived
import com.nothomealone.resources.shopping_list_list_options_deleted
import com.nothomealone.resources.shopping_list_list_options_pinned
import com.nothomealone.resources.shopping_list_list_options_renamed
import com.nothomealone.resources.shopping_list_list_options_restored
import com.nothomealone.resources.shopping_list_list_options_shared
import com.nothomealone.resources.shopping_list_list_options_unpinned
import com.nothomealone.resources.shopping_list_list_screen_added
import com.nothomealone.shoppinglist.data.NewItem
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.shoppinglist.data.ShoppingRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** Runs a shopping screen's changes in its [scope], and says what became of them in [notices]. */
internal class ShoppingChanges(
    private val scope: CoroutineScope,
) {
    private val channel = Channel<ShoppingNotice>(Channel.UNLIMITED)

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<ShoppingNotice> = channel.receiveAsFlow()

    /** Runs [action]; its failure, offline one included, comes back as a [ShoppingNotice.Failed]. */
    fun change(action: suspend () -> Unit) {
        scope.launch { attempt(action = action) }
    }

    suspend fun attempt(
        onFailure: () -> Unit = {},
        action: suspend () -> Unit,
    ) {
        try {
            action()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (exception: Exception) {
            onFailure()
            channel.trySend(ShoppingNotice.Failed(exception))
        }
    }

    fun say(
        text: NoticeText,
        onUndo: (() -> Unit)? = null,
        onKept: () -> Unit = {},
    ) {
        channel.trySend(ShoppingNotice.Done(text, onUndo, onKept))
    }
}

/**
 * Removing things with Undo: what is removed is [hidden] at once, and the server hears of it only once the
 * snackbar goes without Undo, or the member leaves the screen. It is sent on the [appScope], so leaving doesn't
 * cancel it.
 */
internal class UndoableRemoval(
    private val changes: ShoppingChanges,
    private val appScope: AppScope,
) {
    private class Pending(
        val ids: Set<String>,
        val send: suspend () -> Unit,
    )

    private val hiddenIds = MutableStateFlow<Set<String>>(emptySet())
    private var pending: Pending? = null

    /** The ids of what was removed: what waits for its snackbar to go, and what was sent. */
    val hidden: StateFlow<Set<String>> = hiddenIds.asStateFlow()

    /** Hides [ids] and says [text] with Undo; [send] tells the server later. A removal still waiting goes first. */
    fun remove(
        ids: Set<String>,
        text: NoticeText,
        send: suspend () -> Unit,
    ) {
        if (ids.isEmpty()) return
        sendWaiting()
        val removal = Pending(ids, send)
        pending = removal
        hiddenIds.update { it + ids }
        changes.say(text, onUndo = { undo(removal) }, onKept = { if (pending === removal) sendWaiting() })
    }

    /** The member left the screen: a removal still waiting for its snackbar goes now. */
    fun sendWaiting() {
        val removal = pending ?: return
        pending = null
        appScope.launch {
            changes.attempt(onFailure = { hiddenIds.update { it - removal.ids } }, action = removal.send)
        }
    }

    private fun undo(removal: Pending) {
        if (pending !== removal) return
        pending = null
        hiddenIds.update { it - removal.ids }
    }
}

/** What a list's options do: a ViewModel's [listActions]; tests pass only those they follow. */
class ListActions(
    /** A blank name, or the same one, changes nothing. */
    val onRename: (ShoppingList, String) -> Unit = { _, _ -> },
    val onSetPinned: (ShoppingList, Boolean) -> Unit = { _, _ -> },
    val onShare: (ShoppingList) -> Unit = {},
    val onArchive: (ShoppingList) -> Unit = {},
    val onRestore: (ShoppingList) -> Unit = {},
    val onDelete: (ShoppingList) -> Unit = {},
)

/**
 * The changes to a list itself, each needing a connection and saying what it did, with Undo where it can be
 * undone. After a delete, [onDeleted] can do something else than say so.
 */
internal fun ShoppingChanges.listActions(
    repository: ShoppingRepository,
    onDeleted: (ShoppingList) -> Unit = { say(NoticeText.Words(Res.string.shopping_list_list_options_deleted, it.name)) },
): ListActions =
    ListActions(
        onRename = { list, name ->
            val trimmed = name.trim()
            if (trimmed.isNotEmpty() && trimmed != list.name) {
                change {
                    repository.renameList(list.id, trimmed)
                    say(NoticeText.Words(Res.string.shopping_list_list_options_renamed))
                }
            }
        },
        onSetPinned = { list, pinned ->
            change {
                repository.setPinned(list.id, pinned)
                val text = if (pinned) Res.string.shopping_list_list_options_pinned else Res.string.shopping_list_list_options_unpinned
                say(NoticeText.Words(text, list.name), onUndo = { change { repository.setPinned(list.id, !pinned) } })
            }
        },
        onShare = { list ->
            change {
                repository.shareList(list.id)
                say(NoticeText.Words(Res.string.shopping_list_list_options_shared, list.name))
            }
        },
        onArchive = { list ->
            change {
                repository.setArchived(list.id, archived = true)
                say(
                    NoticeText.Words(Res.string.shopping_list_list_options_archived, list.name),
                    onUndo = { change { repository.setArchived(list.id, archived = false) } },
                )
            }
        },
        onRestore = { list ->
            change {
                repository.setArchived(list.id, archived = false)
                say(NoticeText.Words(Res.string.shopping_list_list_options_restored, list.name))
            }
        },
        onDelete = { list ->
            change {
                repository.deleteList(list.id)
                onDeleted(list)
            }
        },
    )

/** Adds [item] to [list] and says so. Taking it back needs a connection, so without one ([mayUndo]) there is no Undo. */
internal fun ShoppingChanges.addItem(
    repository: ShoppingRepository,
    list: ShoppingList,
    item: NewItem,
    mayUndo: Boolean,
) = change {
    val itemId = repository.addItem(list.id, item)
    val undo = { change { repository.deleteItem(list.id, itemId) } }
    say(NoticeText.Words(Res.string.shopping_list_list_screen_added, item.name, list.name), onUndo = undo.takeIf { mayUndo })
}

/** Stars [name] as a family favourite, or unstars its favourite [favouriteId], with Undo. */
internal fun ShoppingChanges.toggleFavourite(
    repository: ShoppingRepository,
    name: String,
    favouriteId: String?,
) = change {
    if (favouriteId == null) {
        val starred = repository.starFavourite(name)
        say(
            NoticeText.Words(Res.string.shopping_list_history_screen_is_favourite, name),
            onUndo = { change { repository.unstarFavourite(starred) } },
        )
    } else {
        repository.unstarFavourite(favouriteId)
        say(
            NoticeText.Words(Res.string.shopping_list_history_screen_not_favourite, name),
            onUndo = { change { repository.starFavourite(name) } },
        )
    }
}
