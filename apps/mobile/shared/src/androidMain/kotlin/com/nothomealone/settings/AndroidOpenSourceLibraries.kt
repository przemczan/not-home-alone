package com.nothomealone.settings

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Reads `res/raw/aboutlibraries.json`, which the plugin writes into the app module's resources (the app
 * module's res/raw/keep.xml keeps it through the release build's resource shrinking); throws
 * [OpenSourceLibrariesMissing] when it is missing or can't be read.
 */
class AndroidOpenSourceLibraries(
    private val context: Context,
) : OpenSourceLibraries {
    override suspend fun libraries(): List<OpenSourceLibrary> =
        withContext(Dispatchers.IO) {
            // The resource is the app module's, so it is looked up by name rather than through an R class.
            @Suppress("DiscouragedApi")
            val id = context.resources.getIdentifier("aboutlibraries", "raw", context.packageName)
            val json =
                id.takeIf { it != 0 }?.let {
                    context.resources
                        .openRawResource(it)
                        .bufferedReader()
                        .use { reader -> reader.readText() }
                }
            openSourceLibrariesFrom(json)
        }
}
