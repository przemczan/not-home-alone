package com.nothomealone.chat.ui.share

import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.text.intl.Locale
import com.nothomealone.chat.ui.components.fileKindIcon
import com.nothomealone.chat.upload.formatBytes
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_files_count
import com.nothomealone.resources.chat_screens_option_files
import com.nothomealone.resources.chat_screens_photo_count
import com.nothomealone.resources.chat_share_text
import com.nothomealone.resources.ic_file_text
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.PictureStrip
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SectionMoreRow
import com.nothomealone.ui.components.sectionRows
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

private val SharedFile.isPicture: Boolean get() = description.mediaType.lowercase().startsWith("image/")

/** "2 photos · 4.1 MB": how much is coming, its size left out while an app didn't say it. */
@Composable
internal fun sharedStatus(items: SharedItems): ScreenStatus {
    val files = items.files
    if (files.isEmpty()) return ScreenStatus(stringResource(Res.string.chat_share_text))
    val count =
        if (files.all {
                it.isPicture
            }
        ) {
            photoCount(files.size)
        } else {
            pluralStringResource(Res.plurals.chat_files_count, files.size, files.size)
        }
    val sizes = files.map { it.description.size }
    val size = if (sizes.all { it >= 0 }) formatBytes(sizes.sum(), Locale.current.language) else null
    return ScreenStatus(listOfNotNull(count, size).joinToString(" · "))
}

@Composable
private fun photoCount(count: Int): String = pluralStringResource(Res.plurals.chat_screens_photo_count, count, count)

/** What is coming: the pictures side by side, the other files as rows, and text on its own by its first line. */
@Composable
internal fun SharedContentRows(items: SharedItems) {
    val (pictures, others) = remember(items) { items.files.partition { it.isPicture } }
    Column {
        if (pictures.isNotEmpty()) PictureStrip(urls = pictures.map { it.file.uri }, label = photoCount(pictures.size))
        OtherFiles(others)
        if (items.files.isEmpty()) {
            ScreenRow(
                title = stringResource(Res.string.chat_share_text),
                // The dock's field holds it whole.
                supporting =
                    items.text
                        ?.lineSequence()
                        ?.firstOrNull { it.isNotBlank() }
                        ?.trim(),
                lead = { LeadTile(Res.drawable.ic_file_text) },
            )
        }
    }
}

@Composable
private fun OtherFiles(files: List<SharedFile>) {
    var expanded by remember(files) { mutableStateOf(false) }
    val shown = files.sectionRows(expanded)
    val language = Locale.current.language
    shown.forEach { file ->
        val description = file.description
        ScreenRow(
            title = description.name,
            supporting = if (description.size >= 0) formatBytes(description.size, language) else null,
            lead = { LeadTile(fileKindIcon(description.mediaType)) },
        )
    }
    if (shown.size < files.size) {
        SectionMoreRow(
            hidden = files.size - shown.size,
            section = stringResource(Res.string.chat_screens_option_files),
            onClick = { expanded = true },
        )
    }
}
