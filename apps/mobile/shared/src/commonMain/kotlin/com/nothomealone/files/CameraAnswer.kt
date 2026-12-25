package com.nothomealone.files

import com.nothomealone.resources.Res
import com.nothomealone.resources.common_camera_none
import com.nothomealone.resources.common_camera_not_allowed
import org.jetbrains.compose.resources.StringResource

/** What asking for the phone's camera came to. */
enum class CameraAnswer {
    Opened,

    /** The phone has no camera the app can open: no camera app on Android, no camera at all in the iOS Simulator. */
    None,

    /** The member doesn't let the app use the camera, which only the phone's settings can change. iOS only. */
    NotAllowed,
}

/** What to tell the member when the camera didn't open; null when it did. */
internal val CameraAnswer.problemText: StringResource?
    get() =
        when (this) {
            CameraAnswer.Opened -> null
            CameraAnswer.None -> Res.string.common_camera_none
            CameraAnswer.NotAllowed -> Res.string.common_camera_not_allowed
        }
