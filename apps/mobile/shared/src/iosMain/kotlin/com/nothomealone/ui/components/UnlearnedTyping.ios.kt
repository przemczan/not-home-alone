package com.nothomealone.ui.components

import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.platform.PlatformTextInputMethodRequest

/** A stand-in that asks the keyboard nothing, until "Go through every module on iOS" (docs/mobile-app/decisions/0033). */
@OptIn(ExperimentalComposeUiApi::class)
internal actual fun PlatformTextInputMethodRequest.unlearned(): PlatformTextInputMethodRequest = this
