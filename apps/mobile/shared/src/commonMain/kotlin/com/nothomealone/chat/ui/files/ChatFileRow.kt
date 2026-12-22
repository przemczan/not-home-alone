package com.nothomealone.chat.ui.files

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.text.intl.Locale
import com.nothomealone.chat.data.ConversationFile
import com.nothomealone.chat.ui.components.fileKindIcon
import com.nothomealone.chat.upload.formatBytes
import com.nothomealone.text.wordStartRanges
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.components.SpinnerSize

/** A file sent in a chat as a row: its name with what [query] found marked, then who sent it, when ([time]) and its size. */
@Composable
internal fun ChatFileRow(
    sent: ConversationFile,
    query: String,
    nameOf: (memberId: String) -> String,
    time: String,
    onClick: () -> Unit,
    saving: Boolean = false,
) {
    val file = sent.file
    val sender = nameOf(sent.authorId).replaceFirstChar { it.titlecase() }
    ScreenRow(
        title = file.name,
        supporting = "$sender · $time · ${formatBytes(file.size, Locale.current.language)}",
        titleMarks = remember(file.name, query) { wordStartRanges(file.name, query) },
        lead = { LeadTile(fileKindIcon(file.mediaType)) },
        trailing = if (saving) ({ Spinner(size = SpinnerSize.Small, contentDescription = null) }) else null,
        onClick = onClick,
    )
}
