package com.nothomealone.chat.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.Pin
import com.nothomealone.links.moduleLinkLabel
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_files_count
import com.nothomealone.resources.chat_messages_deleted
import com.nothomealone.resources.chat_pins_count
import com.nothomealone.resources.chat_viewer_position
import com.nothomealone.resources.ic_pin
import com.nothomealone.ui.components.DesignLook
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.mentions.plainMessageText
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

private val LineShape = RoundedCornerShape(NhaSpacing.space6)

/** The line under a chat's header: the message pinned last and how many there are; a tap opens them all. */
@Composable
internal fun PinnedLine(
    pins: List<Pin>,
    nameOf: (String) -> String,
    onOpen: () -> Unit,
) {
    val latest = pins.firstOrNull() ?: return
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val count = pluralStringResource(Res.plurals.chat_pins_count, pins.size, pins.size)
    Row(
        modifier =
            Modifier
                .padding(horizontal = NhaSpacing.space3)
                .padding(bottom = NhaSpacing.space0Point5)
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.controlLg)
                .nhaFocusRing(interactionSource, LineShape)
                .clip(LineShape)
                .background(if (pressed) colors.accentPressed else DesignLook.fill)
                .clickable(interactionSource = interactionSource, indication = null, role = Role.Button, onClick = onOpen)
                .padding(horizontal = NhaSpacing.space4),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2Point5),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon = Res.drawable.ic_pin, contentDescription = null, size = NhaSpacing.space4Point5, tint = colors.foreground)
        Text(
            text = pinPreview(latest.message, nameOf),
            style = NhaTheme.typography.bodySm,
            color = colors.foreground,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        Text(
            text = stringResource(Res.string.chat_viewer_position, "1", pins.size.toString()),
            style = NhaTheme.typography.bodySm,
            color = colors.mutedForeground,
            maxLines = 1,
            modifier = Modifier.semantics { contentDescription = count },
        )
    }
}

/**
 * A pinned message's text on one line, its link's label for a link without text, its file count for files
 * alone, or "Message deleted".
 */
@Composable
internal fun pinPreview(
    message: Message,
    nameOf: (String) -> String,
): String {
    val link = message.link
    return when {
        message.deleted -> stringResource(Res.string.chat_messages_deleted)
        message.text.isNotEmpty() -> plainMessageText(message.text, nameOf).replace('\n', ' ')
        link != null -> moduleLinkLabel(link)
        else -> pluralStringResource(Res.plurals.chat_files_count, message.files.size, message.files.size)
    }
}
