package com.nothomealone.settings

import com.mikepenz.aboutlibraries.Libs

/** A library the app ships, as About › Licences lists it. */
data class OpenSourceLibrary(
    val name: String,
    /** Its licences' names, such as `Apache License 2.0`. */
    val licences: List<String>,
    /** Its licence's page; null when it names none. */
    val licenceUrl: String? = null,
    /** Its website, else where its code is; null when it names neither. */
    val website: String? = null,
    /** Its licences' own words, where the build kept them. */
    val licenceText: String? = null,
)

/**
 * The libraries this build ships. The AboutLibraries plugin lists each variant's at build time, so the
 * play and fdroid builds each list their own.
 */
fun interface OpenSourceLibraries {
    /** The libraries; throws [OpenSourceLibrariesMissing] when the build's list is missing or unreadable. */
    suspend fun libraries(): List<OpenSourceLibrary>
}

/**
 * The build's list of libraries is missing, empty or can't be read, such as when the release build's
 * resource shrinker took it out: the screen says so rather than showing an empty list.
 */
class OpenSourceLibrariesMissing(
    message: String,
    cause: Throwable? = null,
) : Exception(message, cause)

/**
 * The libraries in [json], the plugin's `aboutlibraries.json` as read from the build, null when there is
 * none; throws [OpenSourceLibrariesMissing] when there is none or it lists nothing readable, as every build
 * ships libraries.
 */
fun openSourceLibrariesFrom(json: String?): List<OpenSourceLibrary> {
    if (json == null) throw OpenSourceLibrariesMissing("aboutlibraries.json is not in the build")
    val libraries =
        try {
            openSourceLibrariesOf(json)
        } catch (unreadable: Exception) {
            throw OpenSourceLibrariesMissing("aboutlibraries.json can't be read", unreadable)
        }
    if (libraries.isEmpty()) throw OpenSourceLibrariesMissing("aboutlibraries.json lists no library")
    return libraries
}

/**
 * The libraries in the plugin's `aboutlibraries.json`, by name, one row for each name: a library split into
 * several artifacts under one name, such as Koin, or published twice, such as JetBrains' Compose for Android
 * over AndroidX's, lists once with every licence of its artifacts.
 */
fun openSourceLibrariesOf(json: String): List<OpenSourceLibrary> =
    Libs
        .Builder()
        .withJson(json)
        .build()
        .libraries
        .groupBy { it.name }
        .map { (name, artifacts) ->
            val licences = artifacts.flatMap { it.licenses }.distinct()
            OpenSourceLibrary(
                name = name,
                licences = licences.map { it.name },
                licenceUrl = licences.firstNotNullOfOrNull { it.url },
                website = artifacts.firstNotNullOfOrNull { it.website ?: it.scm?.url },
                licenceText =
                    licences
                        .mapNotNull { it.licenseContent?.trim()?.ifEmpty { null } }
                        .joinToString("\n\n")
                        .ifEmpty { null },
            )
        }
