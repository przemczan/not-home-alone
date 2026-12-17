package com.nothomealone.platform

/**
 * The tests' stand-in for the maps app: it keeps every place asked for in [opened], and answers [available],
 * whether a maps app is there to open them.
 */
class JvmMapsLauncher(
    var available: Boolean = true,
) : MapsLauncher {
    val opened = mutableListOf<String>()

    override fun openPlace(place: String): Boolean {
        if (available) opened += place
        return available
    }
}
