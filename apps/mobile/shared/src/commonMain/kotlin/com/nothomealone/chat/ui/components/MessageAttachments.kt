package com.nothomealone.chat.ui.components

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.intl.Locale
import androidx.compose.ui.text.style.TextOverflow
import coil3.compose.AsyncImagePainter
import coil3.compose.rememberAsyncImagePainter
import com.composeunstyled.Text
import com.nothomealone.chat.data.MessageFile
import com.nothomealone.chat.data.MessageFileKind
import com.nothomealone.chat.upload.formatBytes
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_files_download
import com.nothomealone.resources.chat_files_open_image
import com.nothomealone.resources.chat_viewer_video
import com.nothomealone.resources.ic_download
import com.nothomealone.resources.ic_play
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.components.SpinnerSize
import com.nothomealone.ui.theme.DarkColors
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.stringResource

/**
 * A message's files, in its bubble's attachment slot (design 7.2): its pictures, then a row for each other
 * file, each in the order sent. An image or a video with a thumbnail is a picture from the server's copy
 * (docs/chat/decisions/0014): one alone keeps its shape within limits, several sit two to a row as squares,
 * an odd last one across its row; a video carries a play badge. Any other file, an image or a video the
 * server made no copy of among them, is a row with its kind's icon, its name, its size and a download mark,
 * which a spinner replaces while its id is in [saving].
 *
 * Tapping an image calls [onOpenImage] with its place among the message's [viewerImages]; tapping a video,
 * a row, or an image with no display copy calls [onDownload] with it. A long-press anywhere is the
 * bubble's own, [onLongPress].
 */
@Composable
fun MessageAttachments(
    files: List<MessageFile>,
    saving: Set<String>,
    onOpenImage: (index: Int) -> Unit,
    onDownload: (MessageFile) -> Unit,
    onLongPress: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val pictures = files.filter { it.isPicture }
    val rows = files.filterNot { it.isPicture }
    val viewable = viewerImages(files)
    val language = Locale.current.language
    Column(
        modifier = modifier.fillMaxWidth().padding(top = NhaSpacing.space0Point5, bottom = NhaSpacing.space1),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5),
    ) {
        if (pictures.isNotEmpty()) {
            Pictures(pictures) { file, pictureModifier ->
                val index = viewable.indexOf(file)
                Picture(
                    file = file,
                    onClick = { if (index >= 0) onOpenImage(index) else onDownload(file) },
                    onLongPress = onLongPress,
                    modifier = pictureModifier,
                )
            }
        }
        rows.forEach { file ->
            FileRow(
                file = file,
                saving = file.id in saving,
                language = language,
                onClick = { onDownload(file) },
                onLongPress = onLongPress,
            )
        }
    }
}

/** The message's images the viewer pages through (design 7.7): those with a thumbnail and a display copy. */
fun viewerImages(files: List<MessageFile>): List<MessageFile> =
    files.filter { it.kind == MessageFileKind.Image && it.thumbnailUrl != null && it.displayUrl != null }

/** An image or a video the server made a thumbnail of, which shows as a picture. */
private val MessageFile.isPicture: Boolean
    get() = (kind == MessageFileKind.Image || kind == MessageFileKind.Video) && thumbnailUrl != null

/** One picture across the width at its own shape, or two to a row as squares, an odd last one across. */
@Composable
private fun Pictures(
    pictures: List<MessageFile>,
    picture: @Composable (MessageFile, Modifier) -> Unit,
) {
    val single = pictures.singleOrNull()
    if (single != null) {
        picture(single, Modifier.fillMaxWidth().aspectRatio(shapeOf(single)))
        return
    }
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
        pictures.chunked(2).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
                row.forEach { file ->
                    picture(file, Modifier.weight(1f).aspectRatio(if (row.size == 1) WIDE else SQUARE))
                }
            }
        }
    }
}

/**
 * A picture's width over its height, from its known size, kept between [TALLEST] and [WIDEST] so a
 * panorama or a screenshot doesn't make the bubble a sliver or a tower; the picture is cropped to it.
 */
private fun shapeOf(file: MessageFile): Float {
    val width = file.width ?: return LANDSCAPE
    val height = file.height ?: return LANDSCAPE
    if (width <= 0 || height <= 0) return LANDSCAPE
    return (width.toFloat() / height).coerceIn(TALLEST, WIDEST)
}

/**
 * A picture from the server's thumbnail on the muted fill, which shows while it loads, with the kind's
 * icon if it can't. A video has the play badge over it. Screen readers hear "Open IMG_2041.jpg" for an
 * image and "Video VID_2043.mp4", with Download as its action, for a video.
 */
@Composable
private fun Picture(
    file: MessageFile,
    onClick: () -> Unit,
    onLongPress: () -> Unit,
    modifier: Modifier,
) {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(NhaRadius.lg)
    val video = file.kind == MessageFileKind.Video
    val description =
        if (video) stringResource(Res.string.chat_viewer_video, file.name) else stringResource(Res.string.chat_files_open_image, file.name)
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val painter = rememberAsyncImagePainter(model = file.thumbnailUrl, contentScale = ContentScale.Crop)
    val state by painter.state.collectAsState()
    Box(
        modifier =
            modifier
                .nhaFocusRing(interactionSource, shape)
                .clip(shape)
                .background(colors.muted)
                // Pressed, the picture dims a little, as the web's thumbnail does on hover.
                .alpha(if (pressed) PRESSED_ALPHA else 1f)
                .combinedClickable(
                    interactionSource = interactionSource,
                    indication = null,
                    role = Role.Button,
                    onClickLabel = if (video) stringResource(Res.string.chat_files_download) else null,
                    onLongClick = onLongPress,
                    onClick = onClick,
                ).semantics { contentDescription = description },
        contentAlignment = Alignment.Center,
    ) {
        when (state) {
            is AsyncImagePainter.State.Success -> {
                Image(painter = painter, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
            }

            is AsyncImagePainter.State.Error -> {
                Icon(
                    icon = fileKindIcon(file.mediaType),
                    contentDescription = null,
                    size = NhaSpacing.space6,
                    tint = colors.mutedForeground,
                )
            }

            else -> {}
        }
        if (video) PlayBadge()
    }
}

/** The play mark on a video's poster: a dark disc with a light triangle, the same in both themes. */
@Composable
private fun PlayBadge() {
    Box(
        modifier = Modifier.size(NhaSpacing.space12).background(DarkColors.overlay, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon = Res.drawable.ic_play, contentDescription = null, size = NhaSpacing.space6, tint = DarkColors.foreground)
    }
}

/**
 * A file as the web's chip: its kind's icon on a small tile, its name cut in the middle so its extension
 * stays, its size, and the download mark, or a spinner while it is saved. It reads as one button, "name,
 * size", with Download as its action.
 */
@Composable
private fun FileRow(
    file: MessageFile,
    saving: Boolean,
    language: String,
    onClick: () -> Unit,
    onLongPress: () -> Unit,
) {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(NhaRadius.lg)
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space12)
                .nhaFocusRing(interactionSource, shape)
                .background(if (pressed) colors.accentPressed else colors.card, shape)
                .border(NhaBorderWidth.borderWidth, colors.border, shape)
                .combinedClickable(
                    interactionSource = interactionSource,
                    indication = null,
                    role = Role.Button,
                    onClickLabel = stringResource(Res.string.chat_files_download),
                    onLongClick = onLongPress,
                    onClick = onClick,
                ).padding(horizontal = NhaSpacing.space3, vertical = NhaSpacing.space2),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2Point5),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier.size(NhaSpacing.space8).background(colors.muted, RoundedCornerShape(NhaRadius.sm)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon = fileKindIcon(file.mediaType), contentDescription = null, size = NhaSpacing.space4, tint = colors.mutedForeground)
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = file.name,
                style = NhaTheme.typography.bodySm.copy(fontWeight = NhaFontWeight.weightMedium),
                color = colors.foreground,
                maxLines = 1,
                overflow = TextOverflow.MiddleEllipsis,
            )
            Text(text = formatBytes(file.size.toLong(), language), style = NhaTheme.typography.caption, color = colors.subtleForeground)
        }
        if (saving) {
            Spinner(size = SpinnerSize.Small, contentDescription = null)
        } else {
            Icon(icon = Res.drawable.ic_download, contentDescription = null, size = NhaSpacing.space4, tint = colors.subtleForeground)
        }
    }
}

/** A picture's shape when its size isn't known: a phone photo's 4:3. */
private const val LANDSCAPE = 4f / 3f

/** The tallest a lone picture shows, 4:5, as a portrait photo is cropped in a feed. */
private const val TALLEST = 4f / 5f

/** The widest a lone picture shows, 2:1. */
private const val WIDEST = 2f

private const val SQUARE = 1f

/** An odd last picture of several, across its row. */
private const val WIDE = 2f

private const val PRESSED_ALPHA = 0.85f
