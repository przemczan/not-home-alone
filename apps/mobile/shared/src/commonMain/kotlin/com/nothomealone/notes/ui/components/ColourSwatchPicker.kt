package com.nothomealone.notes.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import com.nothomealone.notes.data.NoteColour
import com.nothomealone.profile.ColourSwatch
import com.nothomealone.profile.SWATCH_GAP
import com.nothomealone.profile.SWATCH_SIZE
import com.nothomealone.profile.colourName
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.notes_colour_label
import com.nothomealone.resources.notes_colour_none
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.stringResource

/**
 * The colour of a note or a folder (design 8.2 and 8.7): the eight member colours as one radio group, each
 * named by its colour, the chosen one ringed and ticked; with [allowNone], for a note, "No colour" first.
 * A folder always has a colour, so its form leaves [allowNone] off. Each swatch is tagged
 * `colour-<name>`, and No colour `colour-none`.
 */
@Composable
internal fun ColourSwatchPicker(
    selected: NoteColour?,
    onSelect: (NoteColour?) -> Unit,
    allowNone: Boolean,
    modifier: Modifier = Modifier,
) {
    val label = stringResource(Res.string.notes_colour_label)
    FlowRow(
        modifier = modifier.semantics { contentDescription = label }.selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(SWATCH_GAP),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
    ) {
        if (allowNone) {
            NoColourSwatch(selected = selected == null, onClick = { onSelect(null) })
        }
        NoteColour.entries.forEach { colour ->
            key(colour) {
                Box(modifier = Modifier.testTag("colour-${colour.apiValue}")) {
                    ColourSwatch(
                        name = colour.apiValue,
                        label = stringResource(colourName(colour.apiValue)),
                        selected = colour == selected,
                        onClick = { onSelect(colour) },
                    )
                }
            }
        }
    }
}

/** "No colour" as a swatch: the card colour inside a hairline, ringed and ticked when chosen, as [ColourSwatch]. */
@Composable
private fun NoColourSwatch(
    selected: Boolean,
    onClick: () -> Unit,
) {
    val colors = NhaTheme.colors
    val label = stringResource(Res.string.notes_colour_none)
    val interactionSource = remember { MutableInteractionSource() }
    Box(
        modifier =
            Modifier
                .size(NhaSpacing.space12)
                .testTag("colour-none")
                .selectable(
                    selected = selected,
                    interactionSource = interactionSource,
                    indication = null,
                    role = Role.RadioButton,
                    onClick = onClick,
                ).semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier =
                Modifier
                    .size(SWATCH_SIZE + NhaSpacing.space1 * 2)
                    .nhaFocusRing(interactionSource, CircleShape)
                    .then(if (selected) Modifier.border(NhaSpacing.space0Point5, colors.foreground, CircleShape) else Modifier)
                    .padding(NhaSpacing.space1)
                    .clip(CircleShape)
                    .background(colors.card)
                    .border(NhaBorderWidth.borderWidth, colors.borderStrong, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            if (selected) Icon(icon = Res.drawable.ic_check, contentDescription = null, size = NhaSpacing.space5, tint = colors.foreground)
        }
    }
}
