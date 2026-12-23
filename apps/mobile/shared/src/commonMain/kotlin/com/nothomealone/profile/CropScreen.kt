package com.nothomealone.profile

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_profile_mobile_crop_status
import com.nothomealone.resources.accounts_profile_mobile_crop_title
import com.nothomealone.resources.accounts_profile_mobile_turn_photo
import com.nothomealone.resources.accounts_profile_mobile_use_photo
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_rotate_ccw
import com.nothomealone.ui.components.Crop
import com.nothomealone.ui.components.CropRect
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.PictureLayout
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.components.rememberCropState
import org.jetbrains.compose.resources.stringResource

/**
 * A new photo over the profile or a member's page, full screen on black in both themes: the photo under a still circle,
 * which the viewer drags and pinches, and turns from the dock. The [title] says whose it is. A spinner shows while the
 * photo is read. "Use this photo" hands over the square under the circle; the cross and Back leave the photo as it was.
 */
@Composable
internal fun CropScreen(
    crop: CropState,
    onDone: (crop: CropRect, quarterTurns: Int) -> Unit,
    onCancel: () -> Unit,
    title: String = stringResource(Res.string.accounts_profile_mobile_crop_title),
) {
    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        isBackEnabled = true,
        onBackCompleted = onCancel,
    )
    LightSystemBarIcons()
    val ready = crop as? CropState.Ready
    val cropState = ready?.let { rememberCropState(it.photo.width, it.photo.height) }
    PictureLayout(
        title = title,
        status = ScreenStatus(stringResource(Res.string.accounts_profile_mobile_crop_status)),
        onBack = onCancel,
        dock = { dock ->
            Dock(state = dock) {
                DockButtonRow(
                    text = stringResource(Res.string.accounts_profile_mobile_use_photo),
                    icon = Res.drawable.ic_check,
                    onClick = { cropState?.let { onDone(it.cropRect, it.quarterTurns) } },
                    enabled = cropState != null,
                    onCancel = onCancel,
                    secondary =
                        cropState?.let { photo ->
                            DockAction(
                                label = stringResource(Res.string.accounts_profile_mobile_turn_photo),
                                icon = Res.drawable.ic_rotate_ccw,
                                onClick = photo::rotate,
                            )
                        },
                )
            }
        },
    ) {
        if (ready != null && cropState != null) {
            Crop(image = ready.photo.preview, state = cropState, contentDescription = title, modifier = Modifier.fillMaxSize())
        } else {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Spinner() }
        }
    }
}

/**
 * Turns the status bar's icons white while in the composition, for a screen that is dark whatever the
 * theme, and gives them back as they were when it leaves.
 */
@Composable
internal expect fun LightSystemBarIcons()
