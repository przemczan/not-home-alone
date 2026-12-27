package com.nothomealone.settings

import com.nothomealone.resources.Res
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.jetbrains.compose.resources.MissingResourceException

/**
 * Reads `files/aboutlibraries.json`, which the build writes into the iPhone app's own Compose resources; throws
 * [OpenSourceLibrariesMissing] when it is missing or can't be read.
 */
object IosOpenSourceLibraries : OpenSourceLibraries {
    override suspend fun libraries(): List<OpenSourceLibrary> =
        withContext(Dispatchers.Default) {
            val json =
                try {
                    Res.readBytes("files/aboutlibraries.json").decodeToString()
                } catch (_: MissingResourceException) {
                    null
                }
            openSourceLibrariesFrom(json)
        }
}
