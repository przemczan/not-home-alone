package com.nothomealone.ui.components

import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.platform.PlatformTextInputMethodRequest

/** The desktop, which only runs tests, has no keyboard that learns. */
@OptIn(ExperimentalComposeUiApi::class)
internal actual fun PlatformTextInputMethodRequest.unlearned(): PlatformTextInputMethodRequest = this
