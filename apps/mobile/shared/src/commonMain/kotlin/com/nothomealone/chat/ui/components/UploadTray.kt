package com.nothomealone.chat.ui.components

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.intl.Locale
import androidx.compose.ui.text.style.TextOverflow
import coil3.compose.AsyncImagePainter
import coil3.compose.rememberAsyncImagePainter
import com.composeunstyled.Text
import com.nothomealone.chat.upload.Upload
import com.nothomealone.chat.upload.UploadFailure
import com.nothomealone.chat.upload.UploadState
import com.nothomealone.chat.upload.formatBytes
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_files_failed
import com.nothomealone.resources.chat_files_storage_full
import com.nothomealone.resources.chat_files_too_large
import com.nothomealone.resources.chat_files_too_large_no_limit
import com.nothomealone.resources.chat_uploads_cancel
import com.nothomealone.resources.chat_uploads_collapse
import com.nothomealone.resources.chat_uploads_expand
import com.nothomealone.resources.chat_uploads_paused
import com.nothomealone.resources.chat_uploads_percent
import com.nothomealone.resources.chat_uploads_progress
import com.nothomealone.resources.chat_uploads_remove
import com.nothomealone.resources.chat_uploads_retry
import com.nothomealone.resources.chat_uploads_retry_short
import com.nothomealone.resources.chat_uploads_summary
import com.nothomealone.resources.chat_uploads_summary_failed
import com.nothomealone.resources.chat_uploads_uploaded
import com.nothomealone.resources.chat_uploads_waiting
import com.nothomealone.resources.ic_chevron_down
import com.nothomealone.resources.ic_chevron_up
import com.nothomealone.resources.ic_circle_alert
import com.nothomealone.resources.ic_file
import com.nothomealone.resources.ic_file_archive
import com.nothomealone.resources.ic_file_code
import com.nothomealone.resources.ic_file_image
import com.nothomealone.resources.ic_file_music
import com.nothomealone.resources.ic_file_spreadsheet
import com.nothomealone.resources.ic_file_text
import com.nothomealone.resources.ic_file_video_camera
import com.nothomealone.resources.ic_rotate_cw
import com.nothomealone.resources.ic_upload
import com.nothomealone.resources.ic_x
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.IconTile
import com.nothomealone.ui.components.ProgressBar
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/**
 * The composer's upload tray (design 7.5, 7.6), above the field while files are picked for the message:
 * a header summing them up in the web's words ("1 of 4 uploaded, 1 failed") whose chevron folds the rows
 * away, and a row per file in the order they were picked. Each row shows the image's thumbnail from its
 * cached copy, or the file kind's icon; the name; and where it stands: a bar with the percentage, "Waiting,
 * 38 MB", "Paused, 2.9 MB", "Uploaded, 3.1 MB", or why it failed, in red. A failure a retry can mend has
 * Retry ([onRetry]); a file over the limit ([maxFileSize] when its own answer named none) has only its X.
 * X ([onRemove]) cancels a running upload or takes the file out.
 */
@Composable
fun UploadTray(
    uploads: List<Upload>,
    maxFileSize: Long?,
    onRetry: (uploadId: String) -> Unit,
    onRemove: (uploadId: String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(NhaRadius.lg)
    var folded by rememberSaveable { mutableStateOf(false) }
    Column(
        modifier =
            modifier
                .fillMaxWidth()
                .clip(shape)
                .background(colors.muted)
                .border(NhaBorderWidth.borderWidth, colors.border, shape),
    ) {
        TrayHeader(uploads, folded, onToggle = { folded = !folded })
        if (!folded) {
            val language = Locale.current.language
            val hairline = colors.borderSubtle
            uploads.forEach { upload ->
                UploadRow(
                    upload = upload,
                    maxFileSize = maxFileSize,
                    language = language,
                    onRetry = { onRetry(upload.id) },
                    onRemove = { onRemove(upload.id) },
                    modifier =
                        Modifier.drawBehind {
                            drawLine(hairline, Offset.Zero, Offset(size.width, 0f), NhaBorderWidth.borderWidth.toPx())
                        },
                )
            }
        }
    }
}

/** The upload icon, "1 of 4 uploaded, 1 failed", and the chevron that folds the tray or opens it again. */
@Composable
private fun TrayHeader(
    uploads: List<Upload>,
    folded: Boolean,
    onToggle: () -> Unit,
) {
    val colors = NhaTheme.colors
    val done = uploads.count { it.state is UploadState.Uploaded }
    val failed = uploads.count { it.state is UploadState.Failed }
    val total = uploads.size
    val summary =
        if (failed > 0) {
            stringResource(Res.string.chat_uploads_summary_failed, done.toString(), total.toString(), failed.toString())
        } else {
            stringResource(Res.string.chat_uploads_summary, done.toString(), total.toString())
        }
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space12)
                .padding(start = NhaSpacing.space3, end = NhaSpacing.space1),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2Point5),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon = Res.drawable.ic_upload, contentDescription = null, size = NhaSpacing.space5, tint = colors.mutedForeground)
        Text(text = summary, style = NhaTheme.typography.label, color = colors.foreground, modifier = Modifier.weight(1f))
        IconButton(
            icon = if (folded) Res.drawable.ic_chevron_up else Res.drawable.ic_chevron_down,
            contentDescription = stringResource(if (folded) Res.string.chat_uploads_expand else Res.string.chat_uploads_collapse),
            onClick = onToggle,
        )
    }
}

@Composable
private fun UploadRow(
    upload: Upload,
    maxFileSize: Long?,
    language: String,
    onRetry: () -> Unit,
    onRemove: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val failure = (upload.state as? UploadState.Failed)?.failure
    val running = upload.state is UploadState.Waiting || upload.state is UploadState.Uploading || upload.state is UploadState.Paused
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space14)
                .padding(
                    start = NhaSpacing.space3,
                    end = NhaSpacing.space1,
                    top = NhaSpacing.space1Point5,
                    bottom = NhaSpacing.space1Point5,
                ),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        verticalAlignment = if (failure != null) Alignment.Top else Alignment.CenterVertically,
    ) {
        Thumbnail(upload, modifier = if (failure != null) Modifier.padding(top = NhaSpacing.space1) else Modifier)
        Column(modifier = Modifier.weight(1f).then(if (failure != null) Modifier.padding(top = NhaSpacing.space0Point5) else Modifier)) {
            Text(
                text = upload.name,
                style = NhaTheme.typography.body,
                color = NhaTheme.colors.foreground,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (failure != null) {
                FailedState(upload, failure, maxFileSize, language, onRetry)
            } else {
                UploadProgress(upload, language)
            }
        }
        IconButton(
            icon = Res.drawable.ic_x,
            contentDescription =
                stringResource(if (running) Res.string.chat_uploads_cancel else Res.string.chat_uploads_remove, upload.name),
            onClick = onRemove,
        )
    }
}

/** A running or finished upload's line: the bar and its percentage, or "Waiting", "Paused" or "Uploaded" with a size. */
@Composable
private fun UploadProgress(
    upload: Upload,
    language: String,
) {
    val colors = NhaTheme.colors
    when (val state = upload.state) {
        is UploadState.Uploading -> {
            val fraction = if (upload.size > 0) (state.sentBytes.toFloat() / upload.size).coerceIn(0f, 1f) else 0f
            Row(
                modifier = Modifier.fillMaxWidth().padding(top = NhaSpacing.space1Point5),
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                ProgressBar(
                    progress = fraction,
                    contentDescription = stringResource(Res.string.chat_uploads_progress, upload.name),
                    modifier = Modifier.weight(1f),
                )
                Text(
                    text = stringResource(Res.string.chat_uploads_percent, (fraction * PERCENT).toInt().toString()),
                    style = NhaTheme.typography.mono,
                    color = colors.mutedForeground,
                )
            }
        }

        is UploadState.Waiting -> {
            StateLine(stringResource(Res.string.chat_uploads_waiting, formatBytes(upload.size, language)))
        }

        is UploadState.Paused -> {
            StateLine(stringResource(Res.string.chat_uploads_paused, formatBytes(state.sentBytes, language)))
        }

        is UploadState.Uploaded -> {
            StateLine(stringResource(Res.string.chat_uploads_uploaded, formatBytes(upload.size, language)), colors.successForeground)
        }

        is UploadState.Failed -> {}
    }
}

@Composable
private fun StateLine(
    text: String,
    color: Color = NhaTheme.colors.mutedForeground,
) {
    Text(text = text, style = NhaTheme.typography.bodySm, color = color)
}

/** Why the upload failed, in red, and Retry when a retry can mend it. */
@Composable
private fun FailedState(
    upload: Upload,
    failure: UploadFailure,
    maxFileSize: Long?,
    language: String,
    onRetry: () -> Unit,
) {
    val colors = NhaTheme.colors
    val reason =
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
                stringResource(Res.string.chat_files_failed)
            }
        }
    Row(
        modifier = Modifier.padding(top = NhaSpacing.space0Point5),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5),
    ) {
        Icon(
            icon = Res.drawable.ic_circle_alert,
            contentDescription = null,
            size = NhaSpacing.space4Point5,
            tint = colors.destructiveText,
            modifier = Modifier.padding(top = NhaSpacing.spacePx),
        )
        Text(text = reason, style = NhaTheme.typography.bodySm, color = colors.destructiveText)
    }
    if (failure.retryable) {
        val label = stringResource(Res.string.chat_uploads_retry, upload.name)
        Button(
            text = stringResource(Res.string.chat_uploads_retry_short),
            onClick = onRetry,
            variant = ButtonVariant.Ghost,
            leadingIcon = Res.drawable.ic_rotate_cw,
            // Its icon lines up with the name above, as the design's ghost button sits.
            modifier = Modifier.offset(x = -NhaSpacing.space3Point5).semantics { contentDescription = label },
        )
    }
}

/** An image's thumbnail from its cached copy, over the kind's icon, which shows while it loads and when it can't. */
@Composable
private fun Thumbnail(
    upload: Upload,
    modifier: Modifier = Modifier,
) {
    val image = upload.mediaType.lowercase().startsWith("image/")
    Box(modifier = modifier.size(NhaSpacing.space10)) {
        IconTile(icon = fileKindIcon(upload.mediaType), accent = false)
        if (image) {
            val painter = rememberAsyncImagePainter(model = upload.cachedPath, contentScale = ContentScale.Crop)
            val state by painter.state.collectAsState()
            if (state is AsyncImagePainter.State.Success) {
                Image(
                    painter = painter,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(NhaRadius.md)),
                )
            }
        }
    }
}

/** A file's kind as an icon, by its media type, as the web's MessageAttachment picks it. */
internal fun fileKindIcon(mediaType: String): DrawableResource {
    val type = mediaType.lowercase()
    return when {
        type.startsWith("video/") -> Res.drawable.ic_file_video_camera
        type.startsWith("audio/") -> Res.drawable.ic_file_music
        type.startsWith("image/") -> Res.drawable.ic_file_image
        ARCHIVE.containsMatchIn(type) -> Res.drawable.ic_file_archive
        SPREADSHEET.containsMatchIn(type) -> Res.drawable.ic_file_spreadsheet
        CODE.containsMatchIn(type) -> Res.drawable.ic_file_code
        type.startsWith("text/") || DOCUMENT.containsMatchIn(type) -> Res.drawable.ic_file_text
        else -> Res.drawable.ic_file
    }
}

private val ARCHIVE = Regex("zip|compressed|x-tar|gzip|x-7z|x-rar")
private val SPREADSHEET = Regex("spreadsheet|excel|csv")
private val CODE = Regex("html|javascript|json|xml|x-sh|x-python")
private val DOCUMENT = Regex("pdf|msword|wordprocessing|opendocument\\.text")

private const val PERCENT = 100
