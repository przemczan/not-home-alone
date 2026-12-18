package com.nothomealone.platform

/** The tests' stand-in for the share sheet: it keeps every text shared in [shared], and answers [available]. */
class JvmTextSharer(
    var available: Boolean = true,
) : TextSharer {
    val shared = mutableListOf<String>()

    override fun share(text: String): Boolean {
        if (available) shared += text
        return available
    }
}
