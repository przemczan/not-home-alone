package com.nothomealone.chat.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.intl.Locale
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.chat.upload.MAX_FILES_PER_MESSAGE
import com.nothomealone.chat.upload.formatBytes
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_attach_camera
import com.nothomealone.resources.chat_attach_camera_hint
import com.nothomealone.resources.chat_attach_files
import com.nothomealone.resources.chat_attach_files_hint
import com.nothomealone.resources.chat_attach_files_hint_no_limit
import com.nothomealone.resources.chat_attach_media
import com.nothomealone.resources.chat_attach_media_hint
import com.nothomealone.resources.chat_composer_attach
import com.nothomealone.resources.ic_camera
import com.nothomealone.resources.ic_folder_open
import com.nothomealone.resources.ic_image
import com.nothomealone.ui.components.BottomSheetSurface
import com.nothomealone.ui.components.IconTile
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/** What the attach sheet's rows do; each closes the sheet first. */
internal class AttachActions(
    val onCamera: () -> Unit = {},
    val onPhotosAndVideos: () -> Unit = {},
    val onFiles: () -> Unit = {},
)

/**
 * The attach sheet (design 7.4), docked under the composer rather than over the screen: no dim, so the
 * message being written stays in view, and the keyboard closed while it is open. Camera takes a photo or a
 * video, Photos and videos opens the photo picker, up to [MAX_FILES_PER_MESSAGE] at once, and Files the
 * system file picker, "up to {limit} each" once [maxFileSize] is known. Its X and Back close it ([onClose]),
 * Back before the screen goes back; so does each row, before its picker opens.
 */
@Composable
internal fun AttachSheet(
    maxFileSize: Long?,
    actions: AttachActions,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val focusManager = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    LaunchedEffect(Unit) {
        focusManager.clearFocus()
        keyboard?.hide()
    }
    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        isBackEnabled = true,
        onBackCompleted = onClose,
    )

    fun then(action: () -> Unit): () -> Unit =
        {
            onClose()
            action()
        }
    BottomSheetSurface(
        title = stringResource(Res.string.chat_composer_attach),
        onClose = onClose,
        modifier = modifier,
        bottomInsets = WindowInsets.navigationBars.only(WindowInsetsSides.Bottom),
    ) {
        AttachRow(
            icon = Res.drawable.ic_camera,
            title = stringResource(Res.string.chat_attach_camera),
            hint = stringResource(Res.string.chat_attach_camera_hint),
            onClick = then(actions.onCamera),
        )
        AttachRow(
            icon = Res.drawable.ic_image,
            title = stringResource(Res.string.chat_attach_media),
            hint = stringResource(Res.string.chat_attach_media_hint, MAX_FILES_PER_MESSAGE.toString()),
            onClick = then(actions.onPhotosAndVideos),
        )
        AttachRow(
            icon = Res.drawable.ic_folder_open,
            title = stringResource(Res.string.chat_attach_files),
            hint =
                if (maxFileSize != null) {
                    stringResource(Res.string.chat_attach_files_hint, formatBytes(maxFileSize, Locale.current.language))
                } else {
                    stringResource(Res.string.chat_attach_files_hint_no_limit)
                },
            onClick = then(actions.onFiles),
        )
    }
}

/** A source of files: its icon in an accent tile, its name over what it gives. */
@Composable
private fun AttachRow(
    icon: DrawableResource,
    title: String,
    hint: String,
    onClick: () -> Unit,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    UnstyledButton(
        onClick = onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        contentAlignment = Alignment.CenterStart,
        contentPadding = PaddingValues(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space14)
                .nhaFocusRing(interactionSource, RectangleShape)
                .background(if (pressed) colors.accentPressed else Color.Transparent),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4), verticalAlignment = Alignment.CenterVertically) {
            IconTile(icon = icon, accent = true)
            Column {
                Text(text = title, style = NhaTheme.typography.body, color = colors.foreground)
                Text(text = hint, style = NhaTheme.typography.bodySm, color = colors.mutedForeground)
            }
        }
    }
}
