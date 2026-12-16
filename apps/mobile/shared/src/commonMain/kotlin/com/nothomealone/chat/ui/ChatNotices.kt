package com.nothomealone.chat.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_dialog_failed
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.ui.components.SnackbarHostState
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString

/** A snackbar on chat's screens. */
sealed interface ChatNotice {
    /** A change failed: the server refused it, or couldn't be reached. */
    data class Failed(
        val cause: Exception,
    ) : ChatNotice
}

/** Shows each of [notices] on [snackbar]. */
@Composable
internal fun ChatNotices(
    notices: Flow<ChatNotice>,
    snackbar: SnackbarHostState,
) {
    LaunchedEffect(notices, snackbar) {
        notices.collect { notice ->
            launch {
                when (notice) {
                    is ChatNotice.Failed -> snackbar.show(getString(chatFailureText(notice.cause)))
                }
            }
        }
    }
}

/** Why a change failed: the web's "That didn't work. Try again." for a refusal, else that the server is out of reach. */
internal fun chatFailureText(cause: Exception): StringResource =
    if (cause is ApiProblemException) Res.string.chat_dialog_failed else Res.string.common_server_unreachable
