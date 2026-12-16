package com.nothomealone.chat.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_reactions_title
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

/**
 * The fuller set of reactions in a sheet (design 7.3), behind the quick reactions' More: every emoji of
 * [reactionEmoji] under its group's heading, in the web's groups, those the viewer gave ([selected])
 * shown selected. A tap calls [onPick] with the emoji and closes the sheet; [onDismiss] follows its
 * closing, however it closed. The screen shows it with [BottomSheetState.show].
 */
@Composable
fun ReactionPicker(
    state: BottomSheetState,
    selected: Set<String>,
    onPick: (emoji: String) -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val scope = rememberCoroutineScope()
    BottomSheet(state = state, onDismiss = onDismiss, modifier = modifier, title = stringResource(Res.string.chat_reactions_title)) {
        Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
            ReactionGroup.entries.forEach { group ->
                ReactionGroupSection(
                    group = group,
                    selected = selected,
                    onPick = { emoji ->
                        onPick(emoji)
                        scope.launch { state.hide() }
                    },
                )
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ReactionGroupSection(
    group: ReactionGroup,
    selected: Set<String>,
    onPick: (emoji: String) -> Unit,
) {
    Column(modifier = Modifier.fillMaxWidth()) {
        Text(
            text = stringResource(group.title),
            style = NhaTheme.typography.overline,
            color = NhaTheme.colors.mutedForeground,
            modifier = Modifier.padding(bottom = NhaSpacing.space1).semantics { heading() },
        )
        FlowRow(modifier = Modifier.fillMaxWidth()) {
            reactionEmoji.filter { it.group == group }.forEach { reaction ->
                EmojiButton(emoji = reaction.emoji, selected = reaction.emoji in selected, onClick = { onPick(reaction.emoji) })
            }
        }
    }
}
