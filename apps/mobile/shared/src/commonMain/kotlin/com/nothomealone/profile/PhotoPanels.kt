package com.nothomealone.profile

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_profile_mobile_choose_photo
import com.nothomealone.resources.accounts_profile_mobile_take_photo
import com.nothomealone.resources.common_colours_hex
import com.nothomealone.resources.common_colours_hex_invalid
import com.nothomealone.resources.common_colours_picker_apply
import com.nothomealone.resources.ic_camera
import com.nothomealone.resources.ic_image
import com.nothomealone.resources.ic_palette
import com.nothomealone.ui.components.ColourTile
import com.nothomealone.ui.components.ColourTiles
import com.nothomealone.ui.components.DesignLook
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LineField
import com.nothomealone.ui.components.LineFieldKind
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.questionPanel
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.Rgb
import com.nothomealone.ui.theme.memberColor
import com.nothomealone.ui.theme.toRgb
import org.jetbrains.compose.resources.stringResource

/**
 * Changing someone's photo, whose [avatar] shows beside the title: a new one goes on to the crop, and removing it asks
 * first. [more] goes under it, such as the colour.
 */
@Composable
internal fun photoPanel(
    title: String,
    about: String,
    hasPhoto: Boolean,
    onTake: () -> Unit,
    onChoose: () -> Unit,
    onRemove: () -> Unit,
    onClose: () -> Unit,
    avatar: @Composable () -> Unit,
    more: @Composable () -> Unit = {},
): DockPanel {
    val closeThen = { act: () -> Unit ->
        onClose()
        act()
    }
    return DockPanel(key = ProfilePanel.Photo, title = title, onClose = onClose) {
        PanelTitle(title = title, supporting = about, trailing = avatar)
        OptionRow(
            text = stringResource(Res.string.accounts_profile_mobile_take_photo),
            icon = Res.drawable.ic_camera,
            onClick = { closeThen(onTake) },
        )
        OptionRow(
            text = stringResource(Res.string.accounts_profile_mobile_choose_photo),
            icon = Res.drawable.ic_image,
            onClick = { closeThen(onChoose) },
        )
        if (hasPhoto) {
            OptionRow(
                text = stringResource(ProfilePanel.RemovePhoto.title),
                icon = ProfilePanel.RemovePhoto.icon,
                destructive = true,
                onClick = onRemove,
            )
        }
        more()
    }
}

/** Asks before the photo goes, as it can't be brought back. */
@Composable
internal fun removePhotoPanel(
    title: String,
    text: String,
    onRemove: () -> Unit,
    onClose: () -> Unit,
): DockPanel =
    questionPanel(
        key = ProfilePanel.RemovePhoto,
        title = title,
        text = text,
        act = stringResource(ProfilePanel.RemovePhoto.title),
        onAct = onRemove,
        onClose = onClose,
    )

/** The member colours to pick from, and the way to any other, which shows its code once it is the [colour]. */
@Composable
internal fun ColourChoice(
    label: String,
    colour: String,
    onPick: (String) -> Unit,
    onCustom: () -> Unit,
) {
    PanelLabel(label)
    ColourTiles(
        memberColours.map { name ->
            ColourTile(
                label = stringResource(colourName(name)),
                colour = memberColor(name).color,
                selected = name == colour,
            ) { onPick(name) }
        },
    )
    OptionRow(
        text = stringResource(ProfilePanel.Colour.title),
        icon = Res.drawable.ic_palette,
        value = colour.takeIf { Rgb.parse(it) != null },
        onClick = onCustom,
    )
}

/** Any other colour, from the one now: on the square and the slider, or by its code, shown on the [avatar] meanwhile. */
@Composable
internal fun colourPanel(
    colour: String,
    onColourChosen: (String) -> Unit,
    onClose: () -> Unit,
    avatar: @Composable (colour: String) -> Unit,
): DockPanel {
    val title = stringResource(ProfilePanel.Colour.title)
    // Fixed as it opens: a pick before it that couldn't be saved goes back without taking this one along.
    val start = remember { colour }
    val picker = rememberColourPickerState(memberColor(start).color.toRgb())
    val typed = picker.typed
    val use = {
        if (typed != null) {
            onColourChosen(typed)
            onClose()
        }
    }
    return DockPanel(
        key = ProfilePanel.Colour,
        title = title,
        onClose = onClose,
        row = {
            DockButtonRow(text = stringResource(Res.string.common_colours_picker_apply), onClick = use, enabled = typed != null)
        },
    ) {
        PanelTitle(title, trailing = { avatar(picker.colour.toHex()) })
        Column(
            modifier = Modifier.padding(horizontal = DesignLook.sidePadding).padding(bottom = NhaSpacing.space3),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) { ColourArea(picker) }
        LineField(
            state = picker.code,
            label = stringResource(Res.string.common_colours_hex),
            kind = LineFieldKind.Code,
            error = if (typed == null) stringResource(Res.string.common_colours_hex_invalid) else null,
            maxLength = CODE_MAX_LENGTH,
            onDone = use,
        )
    }
}

/** `#` and six hex digits. */
private const val CODE_MAX_LENGTH = 7
