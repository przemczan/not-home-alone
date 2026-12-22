package com.nothomealone.chat.ui.components

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.intl.Locale
import coil3.compose.AsyncImagePainter
import coil3.compose.rememberAsyncImagePainter
import com.nothomealone.chat.ui.DayLabel
import com.nothomealone.chat.upload.FilesBeingSent
import com.nothomealone.chat.upload.Upload
import com.nothomealone.chat.upload.UploadFailure
import com.nothomealone.chat.upload.UploadState
import com.nothomealone.chat.upload.formatBytes
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_files_storage_full
import com.nothomealone.resources.chat_files_too_large
import com.nothomealone.resources.chat_files_too_large_no_limit
import com.nothomealone.resources.chat_screens_being_sent
import com.nothomealone.resources.chat_screens_file_progress
import com.nothomealone.resources.chat_screens_file_sent
import com.nothomealone.resources.chat_screens_file_waiting
import com.nothomealone.resources.chat_screens_not_sent_title
import com.nothomealone.resources.chat_screens_stop_sending
import com.nothomealone.resources.chat_screens_try_again
import com.nothomealone.resources.chat_uploads_paused
import com.nothomealone.resources.chat_uploads_progress
import com.nothomealone.resources.chat_uploads_retry
import com.nothomealone.resources.ic_circle_alert
import com.nothomealone.resources.ic_rotate_cw
import com.nothomealone.resources.ic_x
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.DesignLook
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.LeadSlot
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.ProgressBar
import com.nothomealone.ui.components.RowBox
import com.nothomealone.ui.components.RowWords
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import org.jetbrains.compose.resources.stringResource

/** What the rows of files being sent do. */
internal class BeingSentActions(
    /** "Try again" on a file that failed. */
    val onRetryUpload: (uploadId: String) -> Unit = {},
    /** A file's cross: it isn't sent. */
    val onRemoveUpload: (uploadId: String) -> Unit = {},
    /** "Try again" on the message with the files. */
    val onRetryFiles: () -> Unit = {},
)

internal val FilesBeingSent.isShown: Boolean get() = uploads.isNotEmpty() || coming

/**
 * The files on their way, at the end of the messages: each with its picture or its kind's icon, how far it is,
 * and a cross that stops it. One that failed says why, and offers "Try again" when that can mend it, as does
 * the message itself once its files are all up but it couldn't be posted.
 */
@Composable
internal fun BeingSent(
    files: FilesBeingSent,
    maxFileSize: Long?,
    actions: BeingSentActions,
) {
    val label = stringResource(Res.string.chat_screens_being_sent)
    Column(modifier = Modifier.fillMaxWidth()) {
        DayLabel(label)
        files.uploads.forEach { upload -> UploadRow(upload, maxFileSize, actions) }
        if (files.coming) {
            Box(modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space2), contentAlignment = Alignment.Center) {
                Spinner(contentDescription = label)
            }
        }
        if (files.postFailed) {
            RowBox(minHeight = NhaSpacing.space14, shape = RectangleShape, onClick = null, onOptions = null) {
                LeadSlot { LeadTile(Res.drawable.ic_circle_alert) }
                RowWords(title = stringResource(Res.string.chat_screens_not_sent_title), supporting = null, value = null, wrap = true)
            }
            TryAgain(stringResource(Res.string.chat_screens_try_again), onClick = actions.onRetryFiles)
        }
    }
}

@Composable
private fun UploadRow(
    upload: Upload,
    maxFileSize: Long?,
    actions: BeingSentActions,
) {
    val language = Locale.current.language
    val state = upload.state
    val failure = (state as? UploadState.Failed)?.failure
    RowBox(minHeight = NhaSpacing.space16, shape = RectangleShape, onClick = null, onOptions = null) {
        LeadSlot { UploadPicture(upload) }
        RowWords(title = upload.name, supporting = stateText(upload, maxFileSize, language), value = null, wrap = failure != null)
        IconButton(
            icon = Res.drawable.ic_x,
            contentDescription = stringResource(Res.string.chat_screens_stop_sending, upload.name),
            onClick = { actions.onRemoveUpload(upload.id) },
        )
    }
    if (state is UploadState.Uploading) {
        ProgressBar(
            progress = if (upload.size > 0) (state.sentBytes.toFloat() / upload.size).coerceIn(0f, 1f) else 0f,
            contentDescription = stringResource(Res.string.chat_uploads_progress, upload.name),
            modifier = Modifier.underWords().padding(end = DesignLook.sidePadding, bottom = NhaSpacing.space2),
        )
    }
    if (failure?.retryable == true) {
        TryAgain(stringResource(Res.string.chat_uploads_retry, upload.name), onClick = { actions.onRetryUpload(upload.id) })
    }
}

/** "Try again" under a row's words; [description] says what it tries. */
@Composable
private fun TryAgain(
    description: String,
    onClick: () -> Unit,
) {
    Button(
        text = stringResource(Res.string.chat_screens_try_again),
        onClick = onClick,
        variant = ButtonVariant.Secondary,
        leadingIcon = Res.drawable.ic_rotate_cw,
        modifier = Modifier.underWords().semantics { contentDescription = description },
    )
}

/** In line with the words of the row above: past its side, its 44 dp slot and the gap. */
@Composable
private fun Modifier.underWords(): Modifier = padding(start = DesignLook.sidePadding + NhaSpacing.controlMd + NhaSpacing.space3Point5)

/** How far the file is, or why it failed. */
@Composable
private fun stateText(
    upload: Upload,
    maxFileSize: Long?,
    language: String,
): String =
    when (val state = upload.state) {
        is UploadState.Waiting -> {
            stringResource(Res.string.chat_screens_file_waiting)
        }

        is UploadState.Uploading -> {
            stringResource(
                Res.string.chat_screens_file_progress,
                formatBytes(state.sentBytes, language),
                formatBytes(upload.size, language),
            )
        }

        is UploadState.Paused -> {
            stringResource(Res.string.chat_uploads_paused, formatBytes(state.sentBytes, language))
        }

        is UploadState.Uploaded -> {
            stringResource(Res.string.chat_screens_file_sent, formatBytes(upload.size, language))
        }

        is UploadState.Failed -> {
            failureText(upload, state.failure, maxFileSize, language)
        }
    }

@Composable
private fun failureText(
    upload: Upload,
    failure: UploadFailure,
    maxFileSize: Long?,
    language: String,
): String =
    when (failure) {
        is UploadFailure.TooLarge -> {
            val limit = failure.maxSize ?: maxFileSize
            if (limit != null) {
                stringResource(Res.string.chat_files_too_large, upload.name, formatBytes(limit, language))
            } else {
                stringResource(Res.string.chat_files_too_large_no_limit, upload.name)
            }
        }

        UploadFailure.StorageNearlyFull -> {
            stringResource(Res.string.chat_files_storage_full)
        }

        UploadFailure.Failed -> {
            stringResource(Res.string.chat_screens_not_sent_title)
        }
    }

/** An image from its cached copy, over its kind's tile, which shows while it loads and when it can't. */
@Composable
private fun UploadPicture(upload: Upload) {
    LeadTile(icon = fileKindIcon(upload.mediaType))
    if (!upload.mediaType.lowercase().startsWith("image/")) return
    val painter = rememberAsyncImagePainter(model = upload.cachedPath, contentScale = ContentScale.Crop)
    val state by painter.state.collectAsState()
    if (state is AsyncImagePainter.State.Success) {
        Image(
            painter = painter,
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier.size(NhaSpacing.controlMd).clip(RoundedCornerShape(NhaRadius.lead)),
        )
    }
}
