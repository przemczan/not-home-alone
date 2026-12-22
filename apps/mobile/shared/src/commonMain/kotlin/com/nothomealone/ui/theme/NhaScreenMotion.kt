package com.nothomealone.ui.theme

/**
 * Motion of the app that has no web counterpart, so it is not a design token: [NhaDuration] is generated
 * from the design system's tokens and stays as it is.
 */
object NhaScreenMotion {
    /** The fade between screens of a navigation graph, in milliseconds. */
    val durationScreen: Int = 350

    /** A pushed screen sliding in, in the new design (docs/mobile-app/ui-guidelines.md, section 8), in milliseconds. */
    val durationPushedScreen: Int = 240
}
