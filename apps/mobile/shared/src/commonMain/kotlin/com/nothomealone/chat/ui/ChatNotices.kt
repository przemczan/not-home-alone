package com.nothomealone.chat.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.files.CameraAnswer
import com.nothomealone.files.problemText
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_dialog_failed
import com.nothomealone.resources.chat_direct_open_failed
import com.nothomealone.resources.chat_files_not_usable
import com.nothomealone.resources.chat_files_too_many
import com.nothomealone.resources.chat_poll_closed_meanwhile
import com.nothomealone.resources.chat_poll_vote_failed
import com.nothomealone.resources.chat_screens_members_added
import com.nothomealone.resources.chat_screens_unpinned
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

    /** The picked files couldn't be read or copied into the cache, so none are sent. */
    data object FilesNotUsable : ChatNotice

    /** Files another app shared couldn't be read, so they can't be sent. */
    data object SharedFilesNotUsable : ChatNotice

    /** Members were added to the chat. */
    data object MembersAdded : ChatNotice

    /** A pinned message was unpinned. */
    data object Unpinned : ChatNotice

    /** The attach panel's Camera didn't open. */
    data class CameraUnavailable(
        val answer: CameraAnswer,
    ) : ChatNotice

    /** A file's original was saved: in Downloads, or where the member chose in the save dialog. */
    data class Saved(
        val inDownloads: Boolean,
    ) : ChatNotice

    /** A file's original couldn't be downloaded or written. */
    data object SaveFailed : ChatNotice

    /** A vote in a poll wasn't saved. */
    data object VoteFailed : ChatNotice

    /** A vote wasn't saved because the poll was closed meanwhile. */
    data object PollClosedMeanwhile : ChatNotice
}

/** Shows each of [notices] on [snackbar]. */
@Composable
internal fun ChatNotices(
    notices: Flow<ChatNotice>,
    snackbar: SnackbarHostState,
) {
    LaunchedEffect(notices, snackbar) {
        notices.collect { notice ->
            launch { snackbar.showNotice(notice) }
        }
    }
}

/** Shows [notice], until it goes away. */
internal suspend fun SnackbarHostState.showNotice(notice: ChatNotice) {
    when (notice) {
        is ChatNotice.Failed -> show(getString(chatFailureText(notice.cause)))
        is ChatNotice.DirectMessageFailed -> show(getString(Res.string.chat_direct_open_failed, notice.name))
        is ChatNotice.TooManyFiles -> show(getString(Res.string.chat_files_too_many, notice.max.toString()))
        is ChatNotice.FilesNotUsable -> show(getString(Res.string.chat_files_not_usable))
        is ChatNotice.SharedFilesNotUsable -> show(getString(Res.string.chat_share_not_usable))
        is ChatNotice.MembersAdded -> show(getString(Res.string.chat_screens_members_added))
        is ChatNotice.Unpinned -> show(getString(Res.string.chat_screens_unpinned))
        is ChatNotice.CameraUnavailable -> notice.answer.problemText?.let { show(getString(it)) }
        is ChatNotice.Saved -> show(getString(savedText(notice.inDownloads)))
        is ChatNotice.SaveFailed -> show(getString(Res.string.chat_viewer_save_failed))
        is ChatNotice.VoteFailed -> show(getString(Res.string.chat_poll_vote_failed))
        is ChatNotice.PollClosedMeanwhile -> show(getString(Res.string.chat_poll_closed_meanwhile))
    }
}

/** Why a change failed: the web's "That didn't work. Try again." for a refusal, else that the server is out of reach. */
internal fun chatFailureText(cause: Exception): StringResource =
    if (cause is ApiProblemException) Res.string.chat_dialog_failed else Res.string.common_server_unreachable

private fun savedText(inDownloads: Boolean): StringResource =
    if (inDownloads) Res.string.chat_viewer_saved else Res.string.chat_viewer_saved_chosen
