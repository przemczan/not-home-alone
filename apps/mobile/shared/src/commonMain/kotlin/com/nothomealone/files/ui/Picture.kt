package com.nothomealone.files.ui

import coil3.request.CachePolicy
import coil3.request.ImageRequest

/** A picture the [ImageViewer] shows, by its server's copies. */
data class Picture(
    val id: String,
    val name: String,
    val thumbnailUrl: String?,
    val displayUrl: String?,
    /** Whether its copies may stay in the image cache on the phone; false for what a member may lose sight of. */
    val keptOnDisk: Boolean = true,
)

/** Loads the picture at [url]; one not [keptOnDisk] is neither read from the image cache's files nor written there. */
internal fun ImageRequest.Builder.picture(
    url: String?,
    keptOnDisk: Boolean,
): ImageRequest.Builder = data(url).apply { if (!keptOnDisk) diskCachePolicy(CachePolicy.DISABLED) }
