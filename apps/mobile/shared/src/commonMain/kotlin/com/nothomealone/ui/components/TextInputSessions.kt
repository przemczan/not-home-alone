package com.nothomealone.ui.components

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.platform.PlatformTextInputInterceptor
import androidx.compose.ui.platform.PlatformTextInputMethodRequest
import androidx.compose.ui.platform.PlatformTextInputSession

/**
 * Counts the text input sessions open inside an `InterceptPlatformTextInput`: one is open while a
 * field in it is edited, whatever the field is. A sheet and the dock read it so Back closes the keyboard first.
 */
@OptIn(ExperimentalComposeUiApi::class)
internal class TextInputSessions : PlatformTextInputInterceptor {
    private var open by mutableIntStateOf(0)

    val active: Boolean get() = open > 0

    override suspend fun interceptStartInputMethod(
        request: PlatformTextInputMethodRequest,
        nextHandler: PlatformTextInputSession,
    ): Nothing {
        open++
        try {
            nextHandler.startInputMethod(request)
        } finally {
            open--
        }
    }
}
