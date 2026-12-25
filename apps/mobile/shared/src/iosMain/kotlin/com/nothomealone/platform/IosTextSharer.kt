package com.nothomealone.platform

import platform.UIKit.UIActivityViewController

/** Every iPhone can take text, if only to copy it, so the sheet opens whenever the app is on screen. */
internal object IosTextSharer : TextSharer {
    override fun share(text: String): Boolean =
        showOverApp(UIActivityViewController(activityItems = listOf(text), applicationActivities = null))
}
