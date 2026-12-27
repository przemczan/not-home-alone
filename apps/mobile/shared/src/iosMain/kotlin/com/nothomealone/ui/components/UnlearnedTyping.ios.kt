package com.nothomealone.ui.components

import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.platform.PlatformTextInputMethodRequest
import androidx.compose.ui.text.input.ImeOptions

/** iOS has no switch for learning alone: its keyboard learns nothing from a field without autocorrection. */
@OptIn(ExperimentalComposeUiApi::class)
internal actual fun PlatformTextInputMethodRequest.unlearned(): PlatformTextInputMethodRequest {
    val request = this
    return object : PlatformTextInputMethodRequest by request {
        override val imeOptions: ImeOptions
            get() = request.imeOptions.copy(autoCorrect = false)
    }
}
