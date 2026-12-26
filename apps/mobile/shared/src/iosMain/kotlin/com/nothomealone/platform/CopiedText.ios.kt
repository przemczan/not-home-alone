package com.nothomealone.platform

import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.platform.ClipEntry
import androidx.compose.ui.platform.Clipboard
import platform.Foundation.NSDate
import platform.Foundation.dateWithTimeIntervalSinceNow
import platform.UIKit.UIPasteboard
import platform.UIKit.UIPasteboardOptionExpirationDate
import platform.UIKit.UIPasteboardOptionLocalOnly
import platform.UniformTypeIdentifiers.UTTypeUTF8PlainText
import kotlin.time.Duration.Companion.minutes
import kotlin.time.DurationUnit

@OptIn(ExperimentalComposeUiApi::class)
internal actual fun plainTextClipEntry(text: String): ClipEntry = ClipEntry.withPlainText(text)

/** Long enough to switch to a password manager and paste. */
private val SENSITIVE_TEXT_LIFETIME = 2.minutes

// Past Compose's clipboard, whose entries can't carry the options. Local only: Universal Clipboard would offer the
// text on the member's other devices.
internal actual suspend fun Clipboard.setSensitiveText(text: String) =
    UIPasteboard.generalPasteboard.setItems(
        items = listOf(mapOf(UTTypeUTF8PlainText.identifier to text)),
        options =
            mapOf(
                UIPasteboardOptionLocalOnly to true,
                UIPasteboardOptionExpirationDate to
                    NSDate.dateWithTimeIntervalSinceNow(SENSITIVE_TEXT_LIFETIME.toDouble(DurationUnit.SECONDS)),
            ),
    )

internal actual val systemConfirmsCopy: Boolean = false
