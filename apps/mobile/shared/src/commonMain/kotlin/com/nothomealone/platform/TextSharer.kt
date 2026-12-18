package com.nothomealone.platform

/** Hands text to another app through the system's share sheet, such as recovery codes to a password manager. */
interface TextSharer {
    /** Opens the share sheet with [text]. Answers false when nothing on the phone can take it. */
    fun share(text: String): Boolean
}
