package com.nothomealone.platform

import coil3.PlatformContext
import coil3.SingletonImageLoader
import com.nothomealone.auth.SignOutCleaner
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** Clears the photos and avatars Coil keeps in memory and on disk when the session ends. */
class CoilCacheCleaner(
    private val context: PlatformContext,
) : SignOutCleaner {
    override suspend fun clear() {
        val imageLoader = SingletonImageLoader.get(context)
        imageLoader.memoryCache?.clear()
        withContext(Dispatchers.Default) { imageLoader.diskCache?.clear() }
    }
}
