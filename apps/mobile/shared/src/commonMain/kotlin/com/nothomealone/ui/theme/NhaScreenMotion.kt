package com.nothomealone.ui.theme

/**
 * Motion of the app that has no web counterpart, so it is not a design token: [NhaDuration] is generated
 * from the design system's tokens and stays as it is.
 */
object NhaScreenMotion {
    /** How long something loads before the app says so (docs/mobile-app/ui-guidelines.md, section 7), in milliseconds. */
    val delayLoading: Int = 300
}
