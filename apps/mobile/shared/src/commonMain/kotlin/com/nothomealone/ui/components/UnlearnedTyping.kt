package com.nothomealone.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.platform.InterceptPlatformTextInput
import androidx.compose.ui.platform.PlatformTextInputMethodRequest

/** Asks the keyboard not to learn from, or suggest, what is typed in [content]'s fields, such as a secret link. */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
internal fun UnlearnedTyping(content: @Composable () -> Unit) =
    InterceptPlatformTextInput(
        interceptor = { request, nextHandler -> nextHandler.startInputMethod(request.unlearned()) },
        content = content,
    )

/** This request, asking the platform's keyboard to learn nothing. */
@OptIn(ExperimentalComposeUiApi::class)
internal expect fun PlatformTextInputMethodRequest.unlearned(): PlatformTextInputMethodRequest
