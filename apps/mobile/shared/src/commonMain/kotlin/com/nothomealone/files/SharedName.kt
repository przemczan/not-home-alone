package com.nothomealone.files

import io.ktor.http.ContentType

/**
 * The shared file's name: the sender's [name], without the folders a name mustn't carry, with the
 * extension of what the server sent, as a display copy is WebP whatever the original was.
 */
internal fun sharedName(
    name: String,
    contentType: ContentType?,
): String {
    val safe = name.replace(UNSAFE_IN_NAME, "_").trim().ifEmpty { "file" }
    val extension = contentType?.let { EXTENSIONS[it.withoutParameters().toString().lowercase()] } ?: return safe
    val base = safe.substringBeforeLast('.', safe).ifEmpty { safe }
    return "$base.$extension"
}

private val UNSAFE_IN_NAME = Regex("[/\\\\:*?\"<>|\\x00-\\x1f]")

/** The types the server's copies come in (docs/chat/decisions/0014); an original keeps its own name. */
private val EXTENSIONS = mapOf("image/webp" to "webp", "image/jpeg" to "jpg", "image/png" to "png")
