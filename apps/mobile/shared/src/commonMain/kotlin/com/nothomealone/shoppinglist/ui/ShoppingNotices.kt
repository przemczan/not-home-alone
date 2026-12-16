package com.nothomealone.shoppinglist.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.shopping_list_clear_bought_cleared
import com.nothomealone.resources.shopping_list_errors_forbidden
import com.nothomealone.resources.shopping_list_errors_list_archived
import com.nothomealone.resources.shopping_list_list_menu_archived_toast
import com.nothomealone.resources.shopping_list_list_menu_undo
import com.nothomealone.resources.shopping_list_offline_needs_connection
import com.nothomealone.shoppinglist.data.NeedsConnectionException
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.SnackbarResult
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getPluralString
import org.jetbrains.compose.resources.getString

/** A snackbar on the shopping list's screens. */
sealed interface ShoppingNotice {
    /** A change failed: it needs a connection, the server refused it, or couldn't be reached. */
    data class Failed(
        val cause: Exception,
    ) : ShoppingNotice

    /** [list] was archived: "<name> archived." with Undo, as on the web. */
    data class Archived(
        val list: ShoppingList,
    ) : ShoppingNotice

    /**
     * The bought items [itemIds] were hidden to be cleared (design 6.5): "{{count}} bought items cleared"
     * with Undo; the clear is sent only once the snackbar goes without it.
     */
    data class BoughtCleared(
        val itemIds: Set<String>,
    ) : ShoppingNotice
}

/**
 * Shows each of [notices] on [snackbar]. Undo on an archived list's snackbar calls [onUndoArchive]; on a
 * cleared one [onUndoClear], and its going without Undo [onClearKept].
 */
@Composable
internal fun ShoppingNotices(
    notices: Flow<ShoppingNotice>,
    snackbar: SnackbarHostState,
    onUndoArchive: (ShoppingList) -> Unit = {},
    onUndoClear: (Set<String>) -> Unit = {},
    onClearKept: (Set<String>) -> Unit = {},
) {
    val undo by rememberUpdatedState(onUndoArchive)
    val undoClear by rememberUpdatedState(onUndoClear)
    val keepClear by rememberUpdatedState(onClearKept)
    LaunchedEffect(notices, snackbar) {
        notices.collect { notice ->
            launch {
                when (notice) {
                    is ShoppingNotice.Failed -> {
                        snackbar.show(getString(failureText(notice.cause)))
                    }

                    is ShoppingNotice.Archived -> {
                        val result =
                            snackbar.show(
                                getString(Res.string.shopping_list_list_menu_archived_toast, notice.list.name),
                                actionLabel = getString(Res.string.shopping_list_list_menu_undo),
                            )
                        if (result == SnackbarResult.ActionPerformed) undo(notice.list)
                    }

                    is ShoppingNotice.BoughtCleared -> {
                        val count = notice.itemIds.size
                        val result =
                            snackbar.show(
                                getPluralString(Res.plurals.shopping_list_clear_bought_cleared, count, count),
                                actionLabel = getString(Res.string.shopping_list_list_menu_undo),
                            )
                        if (result == SnackbarResult.ActionPerformed) undoClear(notice.itemIds) else keepClear(notice.itemIds)
                    }
                }
            }
        }
    }
}

/** Why a change failed, as the web's list errors say it (list-errors.ts). */
internal fun failureText(cause: Exception): StringResource =
    when {
        cause is NeedsConnectionException -> {
            Res.string.shopping_list_offline_needs_connection
        }

        cause is ApiProblemException -> {
            when (cause.problem.type) {
                LIST_ARCHIVED -> Res.string.shopping_list_errors_list_archived
                FORBIDDEN -> Res.string.shopping_list_errors_forbidden
                else -> Res.string.common_errors_generic
            }
        }

        else -> {
            Res.string.common_server_unreachable
        }
    }

private const val LIST_ARCHIVED = "/problems/list-archived"
private const val FORBIDDEN = "/problems/forbidden"
