package com.nothomealone.chat.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.Pin
import com.nothomealone.links.ModuleLink
import com.nothomealone.links.moduleLinkLabel
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_files_count
import com.nothomealone.resources.chat_list_preview
import com.nothomealone.resources.chat_messages_deleted
import com.nothomealone.resources.chat_pins_count
import com.nothomealone.resources.chat_pins_title
import com.nothomealone.resources.chat_pins_unpin
import com.nothomealone.resources.chat_reply_go_to
import com.nothomealone.resources.ic_chevron_right
import com.nothomealone.resources.ic_pin
import com.nothomealone.resources.ic_pin_off
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.mentions.plainMessageText
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/**
 * The strip under the top bar (`.chat-pinbar`): how many messages are pinned over the latest one, as
 * "Tomek: text"; a tap opens [sheet], the pins in full.
 */
@Composable
internal fun PinnedStrip(
    pins: List<Pin>,
    nameOf: (String) -> String,
    onOpen: () -> Unit,
) {
    val latest = pins.firstOrNull() ?: return
    val colors = NhaTheme.colors
    val hairline = colors.border
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space14)
                .nhaFocusRing(interactionSource, RectangleShape)
                .background(if (pressed) colors.accentPressed else colors.card)
                .drawBehind {
                    val y = size.height - NhaBorderWidth.borderWidth.toPx() / 2
                    drawLine(hairline, Offset(0f, y), Offset(size.width, y), NhaBorderWidth.borderWidth.toPx())
                }.clickable(interactionSource = interactionSource, indication = null, role = Role.Button, onClick = onOpen)
                .padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space1Point5),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon = Res.drawable.ic_pin, contentDescription = null, size = NhaSpacing.space5, tint = colors.brand)
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = pluralStringResource(Res.plurals.chat_pins_count, pins.size, pins.size),
                style = NhaTheme.typography.label,
                color = colors.foreground,
            )
            Text(
                text = stringResource(Res.string.chat_list_preview, nameOf(latest.message.authorId), pinPreview(latest.message, nameOf)),
                style = NhaTheme.typography.bodySm,
                color = colors.mutedForeground,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Icon(icon = Res.drawable.ic_chevron_right, contentDescription = null, size = NhaSpacing.space5, tint = colors.subtleForeground)
    }
}

/**
 * The pinned messages in a sheet, the latest first, each by its author: a tap closes it and brings the
 * message into view ([onShow]); Unpin, where the member may, takes it off. A pin's link shows in full under
 * it, outside its button: a tap on one the member may open closes the sheet and opens it ([onOpenLink]).
 */
@Composable
internal fun PinnedMessagesSheet(
    state: BottomSheetState,
    pins: List<Pin>,
    nameOf: (String) -> String,
    onShow: (messageId: String) -> Unit,
    onUnpin: (Message) -> Unit,
    onOpenLink: (path: String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    BottomSheet(state = state, onDismiss = {}, title = stringResource(Res.string.chat_pins_title)) {
        Column(modifier = Modifier.fillMaxWidth()) {
            pins.forEach { pin ->
                PinRow(
                    pin = pin,
                    nameOf = nameOf,
                    onShow = {
                        scope.launch { state.hide() }
                        onShow(pin.message.id)
                    },
                    onUnpin = if (pin.message.can.pin) ({ onUnpin(pin.message) }) else null,
                )
                pin.message.link?.takeUnless { pin.message.deleted }?.let { link ->
                    ModuleLink(
                        link = link,
                        onOpen = { path ->
                            scope.launch { state.hide() }
                            onOpenLink(path)
                        },
                        modifier = Modifier.padding(start = NhaSpacing.space5, end = NhaSpacing.space5, bottom = NhaSpacing.space2),
                    )
                }
            }
        }
    }
}

@Composable
private fun PinRow(
    pin: Pin,
    nameOf: (String) -> String,
    onShow: () -> Unit,
    onUnpin: (() -> Unit)?,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val author = nameOf(pin.message.authorId)
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space14)
                .nhaFocusRing(interactionSource, RectangleShape)
                .background(if (pressed) colors.accentPressed else colors.popover)
                .clickable(
                    interactionSource = interactionSource,
                    indication = null,
                    role = Role.Button,
                    onClickLabel = stringResource(Res.string.chat_reply_go_to, author),
                    onClick = onShow,
                ).padding(start = NhaSpacing.space5, end = NhaSpacing.space2, top = NhaSpacing.space2, bottom = NhaSpacing.space2),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(text = author, style = NhaTheme.typography.label, color = colors.foreground)
            Text(
                text = pinPreview(pin.message, nameOf),
                style = NhaTheme.typography.bodySm,
                color = colors.mutedForeground,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
        if (onUnpin != null) {
            IconButton(icon = Res.drawable.ic_pin_off, contentDescription = stringResource(Res.string.chat_pins_unpin), onClick = onUnpin)
        }
    }
}

/**
 * A pinned message's text on one line, its link's label for a link without text, its file count for files
 * alone, or "Message deleted".
 */
@Composable
private fun pinPreview(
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
