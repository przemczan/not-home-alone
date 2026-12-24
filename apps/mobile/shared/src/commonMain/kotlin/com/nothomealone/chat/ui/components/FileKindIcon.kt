package com.nothomealone.chat.ui.components

import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_file
import com.nothomealone.resources.ic_file_archive
import com.nothomealone.resources.ic_file_code
import com.nothomealone.resources.ic_file_image
import com.nothomealone.resources.ic_file_music
import com.nothomealone.resources.ic_file_spreadsheet
import com.nothomealone.resources.ic_file_text
import com.nothomealone.resources.ic_file_video_camera
import org.jetbrains.compose.resources.DrawableResource

/** A file's kind as an icon, by its media type, as the web's MessageAttachment picks it. */
internal fun fileKindIcon(mediaType: String): DrawableResource {
    val type = mediaType.lowercase()
    return when {
        type.startsWith("video/") -> Res.drawable.ic_file_video_camera
        type.startsWith("audio/") -> Res.drawable.ic_file_music
        type.startsWith("image/") -> Res.drawable.ic_file_image
        ARCHIVE.containsMatchIn(type) -> Res.drawable.ic_file_archive
        SPREADSHEET.containsMatchIn(type) -> Res.drawable.ic_file_spreadsheet
        CODE.containsMatchIn(type) -> Res.drawable.ic_file_code
        type.startsWith("text/") || DOCUMENT.containsMatchIn(type) -> Res.drawable.ic_file_text
        else -> Res.drawable.ic_file
    }
}

private val ARCHIVE = Regex("zip|compressed|x-tar|gzip|x-7z|x-rar")
private val SPREADSHEET = Regex("spreadsheet|excel|csv")
private val CODE = Regex("html|javascript|json|xml|x-sh|x-python")
private val DOCUMENT = Regex("pdf|msword|wordprocessing|opendocument\\.text")
