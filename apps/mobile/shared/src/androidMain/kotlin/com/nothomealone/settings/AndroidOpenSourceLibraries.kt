package com.nothomealone.settings

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** Reads `res/raw/aboutlibraries.json`, which the plugin writes into the app module's resources. */
class AndroidOpenSourceLibraries(
    private val context: Context,
) : OpenSourceLibraries {
    override suspend fun libraries(): List<OpenSourceLibrary> =
        withContext(Dispatchers.IO) {
            // The resource is the app module's, so it is looked up by name rather than through an R class.
            @Suppress("DiscouragedApi")
            val id = context.resources.getIdentifier("aboutlibraries", "raw", context.packageName)
            if (id == 0) return@withContext emptyList()
            openSourceLibrariesOf(
                context.resources
                    .openRawResource(id)
                    .bufferedReader()
                    .use { it.readText() },
            )
        }
}
