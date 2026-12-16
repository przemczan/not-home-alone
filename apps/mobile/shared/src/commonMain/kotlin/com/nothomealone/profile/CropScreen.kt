package com.nothomealone.profile

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.style.TextAlign
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_profile_mobile_cancel
import com.nothomealone.resources.accounts_profile_mobile_crop_hint
import com.nothomealone.resources.accounts_profile_mobile_done
import com.nothomealone.resources.accounts_profile_mobile_rotate
import com.nothomealone.resources.ic_rotate_ccw
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Crop
import com.nothomealone.ui.components.CropRect
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.components.rememberCropState
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import org.jetbrains.compose.resources.stringResource

/**
 * Design 4.3, full screen over the profile: the photo under a still circle, which the member drags,
 * pinches and turns, with Cancel, Rotate and Done below. It is dark in both themes so the photo reads
 * well, with white status bar icons. A spinner shows while the photo is read. "Done" hands over the
 * square under the circle; "Cancel" and Back leave the photo as it was.
 */
@Composable
internal fun CropScreen(
    crop: CropState,
    onDone: (crop: CropRect, quarterTurns: Int) -> Unit,
    onCancel: () -> Unit,
) {
    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        isBackEnabled = true,
        onBackCompleted = onCancel,
    )
    LightSystemBarIcons()
    NhaTheme(mode = ThemeMode.Dark) {
        val colors = NhaTheme.colors
        val hint = stringResource(Res.string.accounts_profile_mobile_crop_hint)
        val ready = crop as? CropState.Ready
        val cropState = ready?.let { rememberCropState(it.photo.width, it.photo.height) }
        Column(
            modifier =
                Modifier
                    .fillMaxSize()
                    .background(colors.background)
                    // Taps on the screen's empty parts mustn't reach the profile under it.
                    .pointerInput(Unit) { awaitPointerEventScope { while (true) awaitPointerEvent() } },
        ) {
            Text(
                text = hint,
                style = NhaTheme.typography.label,
                color = colors.mutedForeground,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.statusBars).padding(NhaSpacing.space4),
            )
            Box(modifier = Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                if (ready != null && cropState != null) {
                    Crop(image = ready.photo.preview, state = cropState, contentDescription = hint, modifier = Modifier.fillMaxSize())
                } else {
                    Spinner()
                }
            }
            val hairline = colors.border
            Row(
                modifier =
                    Modifier
                        .fillMaxWidth()
                        .drawBehind {
                            drawLine(hairline, Offset(0f, 0f), Offset(size.width, 0f), NhaBorderWidth.borderWidth.toPx())
                        }.windowInsetsPadding(WindowInsets.navigationBars)
                        .padding(start = NhaSpacing.space3, end = NhaSpacing.space3, top = NhaSpacing.space2, bottom = NhaSpacing.space8),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Button(text = stringResource(Res.string.accounts_profile_mobile_cancel), onClick = onCancel, variant = ButtonVariant.Ghost)
                IconButton(
                    icon = Res.drawable.ic_rotate_ccw,
                    contentDescription = stringResource(Res.string.accounts_profile_mobile_rotate),
                    onClick = { cropState?.rotate() },
                    enabled = cropState != null,
                )
                Button(
                    text = stringResource(Res.string.accounts_profile_mobile_done),
                    onClick = { cropState?.let { onDone(it.cropRect, it.quarterTurns) } },
                    enabled = cropState != null,
                )
            }
        }
    }
}

/**
 * Turns the status bar's icons white while in the composition, for a screen that is dark whatever the
 * theme, and gives them back as they were when it leaves.
 */
@Composable
internal expect fun LightSystemBarIcons()
