package com.nothomealone.notes.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.notes.data.NoteColour
import com.nothomealone.resources.Res
import com.nothomealone.resources.notes_folders_count
import com.nothomealone.shell.memberColor
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.pluralStringResource

// `.notes-folder` is 132 px wide; no spacing token is 132.
private val FOLDER_TILE_WIDTH = 132.dp

/**
 * A tile of the folder strip that scrolls sideways on the notes screen (design 8.1, `.notes-folder`): the
 * [icon] and the [name] on one line, "6 notes" under them when [count] is known. A folder's icon takes its
 * [colour]; No folder and Archive, with none, are plain. [selected] marks the place shown now. Tapping it
 * pushes the folder (8.2).
 */
@Composable
internal fun FolderChip(
    name: String,
    count: Int?,
    colour: NoteColour?,
    icon: DrawableResource,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    selected: Boolean = false,
) {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(NhaRadius.lg)
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val iconTint = colour?.let { memberColor(it.apiValue).foreground } ?: colors.mutedForeground
    val background =
        when {
            pressed -> colors.accentPressed
            selected -> colors.rowSelected
            else -> colors.card
        }
    UnstyledButton(
        onClick = onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        contentAlignment = Alignment.TopStart,
        contentPadding = PaddingValues(horizontal = NhaSpacing.space3, vertical = NhaSpacing.space2Point5),
        modifier =
            modifier
                .width(FOLDER_TILE_WIDTH)
                .semantics { this.selected = selected }
                .nhaFocusRing(interactionSource, shape)
                .background(background, shape)
                .border(NhaBorderWidth.borderWidth, if (selected) colors.borderStrong else colors.border, shape),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                Icon(icon = icon, contentDescription = null, size = NhaSpacing.space5, tint = iconTint)
                Text(
                    text = name,
                    style = NhaTheme.typography.label,
                    color = colors.foreground,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            if (count != null) {
                Text(
                    text = pluralStringResource(Res.plurals.notes_folders_count, count, count),
                    style = NhaTheme.typography.bodySm,
                    color = colors.mutedForeground,
                    maxLines = 1,
                )
            }
        }
    }
}
