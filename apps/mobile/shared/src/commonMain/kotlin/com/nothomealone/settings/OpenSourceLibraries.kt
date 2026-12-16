package com.nothomealone.settings

import com.mikepenz.aboutlibraries.Libs

/** A library the app ships, as About › Open-source licences lists it. */
data class OpenSourceLibrary(
    val name: String,
    /** Its licences' names, such as `Apache License 2.0`. */
    val licences: List<String>,
    /** Its licence's page, else its website; null when it names neither. */
    val url: String?,
)

/**
 * The libraries this build ships. The AboutLibraries plugin lists each variant's at build time, so the
 * play and fdroid builds each list their own.
 */
fun interface OpenSourceLibraries {
    suspend fun libraries(): List<OpenSourceLibrary>
}

/** The libraries in the plugin's `aboutlibraries.json`, by name. */
fun openSourceLibrariesOf(json: String): List<OpenSourceLibrary> =
    Libs
        .Builder()
        .withJson(json)
        .build()
        .libraries
        .map { library ->
            OpenSourceLibrary(
                name = library.name,
                licences = library.licenses.map { it.name },
                url = library.licenses.firstNotNullOfOrNull { it.url } ?: library.website ?: library.scm?.url,
            )
        }
