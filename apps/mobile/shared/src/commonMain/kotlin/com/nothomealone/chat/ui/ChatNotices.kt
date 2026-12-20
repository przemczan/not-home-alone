package com.nothomealone.chat.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_attach_no_camera_app
import com.nothomealone.resources.chat_dialog_failed
import com.nothomealone.resources.chat_direct_open_failed
import com.nothomealone.resources.chat_files_not_usable
import com.nothomealone.resources.chat_files_too_many
import com.nothomealone.resources.chat_share_not_usable
import com.nothomealone.resources.chat_viewer_save_failed
import com.nothomealone.resources.chat_viewer_saved
import com.nothomealone.resources.chat_viewer_saved_chosen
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

    /** The direct message with the member named [name] couldn't be opened. */
    data class DirectMessageFailed(
        val name: String,
    ) : ChatNotice

    /** More files were picked than a message takes: those past [max] were left out. */
    data class TooManyFiles(
        val max: Int,
    ) : ChatNotice

    /** The picked files couldn't be read or copied into the cache, so none went in the tray. */
    data object FilesNotUsable : ChatNotice

    /** Files another app shared couldn't be read, so they can't be sent (design 7.8). */
    data object SharedFilesNotUsable : ChatNotice

    /** The attach sheet's Camera found no camera app on the phone. */
    data object NoCameraApp : ChatNotice

    /** A file's original was saved: in Downloads, or where the member chose in the save dialog. */
    data class Saved(
        val inDownloads: Boolean,
    ) : ChatNotice

    /** A file's original couldn't be downloaded or written. */
    data object SaveFailed : ChatNotice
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
                    is ChatNotice.DirectMessageFailed -> snackbar.show(getString(Res.string.chat_direct_open_failed, notice.name))
                    is ChatNotice.TooManyFiles -> snackbar.show(getString(Res.string.chat_files_too_many, notice.max.toString()))
                    is ChatNotice.FilesNotUsable -> snackbar.show(getString(Res.string.chat_files_not_usable))
                    is ChatNotice.SharedFilesNotUsable -> snackbar.show(getString(Res.string.chat_share_not_usable))
                    is ChatNotice.NoCameraApp -> snackbar.show(getString(Res.string.chat_attach_no_camera_app))
                    is ChatNotice.Saved -> snackbar.show(getString(savedText(notice.inDownloads)))
                    is ChatNotice.SaveFailed -> snackbar.show(getString(Res.string.chat_viewer_save_failed))
                }
            }
        }
    }
}

/** Why a change failed: the web's "That didn't work. Try again." for a refusal, else that the server is out of reach. */
internal fun chatFailureText(cause: Exception): StringResource =
    if (cause is ApiProblemException) Res.string.chat_dialog_failed else Res.string.common_server_unreachable

private fun savedText(inDownloads: Boolean): StringResource =
    if (inDownloads) Res.string.chat_viewer_saved else Res.string.chat_viewer_saved_chosen
