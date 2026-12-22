package com.nothomealone.shoppinglist.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.shopping_list_errors_forbidden
import com.nothomealone.resources.shopping_list_errors_list_archived
import com.nothomealone.resources.shopping_list_list_menu_undo
import com.nothomealone.resources.shopping_list_offline_needs_connection
import com.nothomealone.resources.shopping_list_order_screen_moved
import com.nothomealone.shoppinglist.data.Category
import com.nothomealone.shoppinglist.data.NeedsConnectionException
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.SnackbarResult
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.PluralStringResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getPluralString
import org.jetbrains.compose.resources.getString

/** What a shopping screen tells the member once, as a snackbar. */
sealed interface ShoppingNotice {
    /** A change failed: it needs a connection, the server refused it, or couldn't be reached. */
    data class Failed(
        val cause: Exception,
    ) : ShoppingNotice

    /** Something was done, as [text] says, with Undo when there is an [onUndo]; [onKept] once it can't be undone any more. */
    class Done(
        val text: NoticeText,
        val onUndo: (() -> Unit)? = null,
        val onKept: () -> Unit = {},
    ) : ShoppingNotice
}

/** The words of a [ShoppingNotice.Done]. */
sealed interface NoticeText {
    /** "Milk added to Weekly shop". */
    data class Words(
        val text: StringResource,
        val arguments: List<String>,
    ) : NoticeText {
        constructor(text: StringResource, vararg arguments: String) : this(text, arguments.toList())
    }

    /** "3 bought items cleared". */
    data class Counted(
        val text: PluralStringResource,
        val count: Int,
    ) : NoticeText

    /** "Bakery is now number 2". */
    data class Moved(
        val category: Category,
        val position: Int,
    ) : NoticeText
}

/** Shows each of [notices] on [snackbar]. */
@Composable
internal fun ShoppingNotices(
    notices: Flow<ShoppingNotice>,
    snackbar: SnackbarHostState,
) {
    LaunchedEffect(notices, snackbar) {
        notices.collect { notice ->
            launch {
                when (notice) {
                    is ShoppingNotice.Failed -> snackbar.show(getString(failureText(notice.cause)))
                    is ShoppingNotice.Done -> showDone(notice, snackbar)
                }
            }
        }
    }
}

private suspend fun showDone(
    notice: ShoppingNotice.Done,
    snackbar: SnackbarHostState,
) {
    val text =
        when (val said = notice.text) {
            is NoticeText.Words -> {
                getString(said.text, *said.arguments.toTypedArray())
            }

            is NoticeText.Counted -> {
                getPluralString(said.text, said.count, said.count)
            }

            is NoticeText.Moved -> {
                getString(
                    Res.string.shopping_list_order_screen_moved,
                    getString(categoryName(said.category)),
                    said.position.toString(),
                )
            }
        }
    val undo = notice.onUndo
    val result = snackbar.show(text, actionLabel = undo?.let { getString(Res.string.shopping_list_list_menu_undo) })
    if (undo != null && result == SnackbarResult.ActionPerformed) undo() else notice.onKept()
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
