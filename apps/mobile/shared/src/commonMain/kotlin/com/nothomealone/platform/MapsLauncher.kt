package com.nothomealone.platform

/** Opens a place in the phone's maps app, as an event's place does (design 10.6). */
interface MapsLauncher {
    /** Searches the maps app for [place], an address or a name as typed. Answers false when no app opens it. */
    fun openPlace(place: String): Boolean

    /** Shows the spot at [latitude] and [longitude] in the maps app, labelled [name]. Answers as [openPlace] does. */
    fun openSpot(
        latitude: Double,
        longitude: Double,
        name: String,
    ): Boolean = openPlace("$latitude,$longitude($name)")
}
