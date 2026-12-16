package com.nothomealone.chat.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.semantics
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_reactions_label
import com.nothomealone.resources.chat_reactions_more
import com.nothomealone.resources.ic_smile_plus
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/**
 * The quick reactions above a long-pressed message (design 7.3): the six of [quickReactions] on a raised
 * pill, those the viewer gave ([selected]) shown selected, then the smile-plus, More reactions, which
 * calls [onMore] for the screen to open the [ReactionPicker]. A tap on an emoji calls [onPick]: the
 * screen gives it, or takes the viewer's own back, and closes the actions.
 */
@Composable
fun QuickReactions(
    selected: Set<String>,
    onPick: (emoji: String) -> Unit,
    onMore: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val label = stringResource(Res.string.chat_reactions_label)
    Row(
        modifier =
            modifier
                .semantics {
                    contentDescription = label
                    isTraversalGroup = true
                }.then(NhaTheme.shadows.md.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(CircleShape, shadow) })
                .background(NhaTheme.colors.popover, CircleShape)
                .padding(NhaSpacing.space1),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        quickReactions.forEach { emoji ->
            EmojiButton(emoji = emoji, selected = emoji in selected, onClick = { onPick(emoji) })
        }
        IconButton(icon = Res.drawable.ic_smile_plus, contentDescription = stringResource(Res.string.chat_reactions_more), onClick = onMore)
    }
}
