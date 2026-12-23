package com.nothomealone.notes.ui.components

import androidx.compose.runtime.Composable
import com.nothomealone.notes.data.NoteColour
import com.nothomealone.profile.colourName
import com.nothomealone.resources.Res
import com.nothomealone.resources.notes_mobile_note_no_colour
import com.nothomealone.ui.components.ColourTile
import com.nothomealone.ui.components.ColourTiles
import com.nothomealone.ui.theme.memberColor
import org.jetbrains.compose.resources.stringResource

/** The colour of a note or a folder to pick; for a note, [allowNone], which "None" is first. */
@Composable
internal fun NoteColours(
    selected: NoteColour?,
    onSelect: (NoteColour?) -> Unit,
    allowNone: Boolean,
) {
    val none =
        ColourTile(stringResource(Res.string.notes_mobile_note_no_colour), colour = null, selected = selected == null) { onSelect(null) }
    ColourTiles(
        listOfNotNull(none.takeIf { allowNone }) +
            NoteColour.entries.map { colour ->
                ColourTile(
                    label = stringResource(colourName(colour.apiValue)),
                    colour = memberColor(colour.apiValue).color,
                    selected = colour == selected,
                ) { onSelect(colour) }
            },
    )
}
