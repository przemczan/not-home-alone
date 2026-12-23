package com.nothomealone.profile

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_fields_display_name
import com.nothomealone.resources.accounts_profile_mobile_change_photo
import com.nothomealone.resources.accounts_validation_display_name
import com.nothomealone.resources.common_colours_blue
import com.nothomealone.resources.common_colours_custom
import com.nothomealone.resources.common_colours_green
import com.nothomealone.resources.common_colours_label
import com.nothomealone.resources.common_colours_orange
import com.nothomealone.resources.common_colours_pink
import com.nothomealone.resources.common_colours_red
import com.nothomealone.resources.common_colours_teal
import com.nothomealone.resources.common_colours_violet
import com.nothomealone.resources.common_colours_yellow
import com.nothomealone.resources.common_languages_en
import com.nothomealone.resources.common_languages_pl
import com.nothomealone.resources.ic_camera
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_palette
import com.nothomealone.resources.mobile_notifications_day_and_month
import com.nothomealone.shell.memberColor
import com.nothomealone.today.monthName
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.MinimumTouchTarget
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.Rgb
import com.nothomealone.ui.theme.nhaFocusRing
import com.nothomealone.ui.theme.toRgb
import kotlinx.coroutines.launch
import kotlinx.datetime.Month
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.decodeToImageBitmap
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Clock

/**
 * The 96 dp photo with the camera badge at its corner, one "Change photo" button: the new photo while it
 * uploads (with a spinner) and until the profile shows it, else the avatar or the initials in the colour.
 */
@Composable
internal fun ProfilePhoto(
    name: String,
    colour: String,
    photoUrl: String?,
    pendingJpeg: ByteArray?,
    uploading: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    val color = memberColor(colour)
    val changePhoto = stringResource(Res.string.accounts_profile_mobile_change_photo)
    val interactionSource = remember { MutableInteractionSource() }
    val pending = pendingJpeg
    val pendingBitmap = remember(pending) { pending?.let { runCatching { it.decodeToImageBitmap() }.getOrNull() } }
    Box(
        modifier =
            modifier
                // Room for the badge, which sits over the photo's lower right edge as on the design.
                .size(width = AvatarSize.Xxl.diameter + BADGE_OVERHANG_X * 2, height = AvatarSize.Xxl.diameter + BADGE_OVERHANG_Y * 2)
                .nhaFocusRing(interactionSource, CircleShape)
                .clickable(interactionSource = interactionSource, indication = null, role = Role.Button, onClick = onClick)
                .clearAndSetSemantics {
                    contentDescription = changePhoto
                },
    ) {
        if (pendingBitmap != null) {
            Box(
                modifier =
                    Modifier
                        .align(Alignment.Center)
                        .size(AvatarSize.Xxl.diameter)
                        .clip(CircleShape)
                        .border(NhaSpacing.space0Point5, color.color, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Image(
                    bitmap = pendingBitmap,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.matchParentSize(),
                )
                if (uploading) {
                    Box(modifier = Modifier.matchParentSize().background(colors.overlay))
                    Spinner(contentDescription = null)
                }
            }
        } else {
            Avatar(
                name = name,
                color = color,
                size = AvatarSize.Xxl,
                photoUrl = photoUrl,
                modifier = Modifier.align(Alignment.Center),
            )
        }
        CameraBadge(modifier = Modifier.align(Alignment.BottomEnd))
    }
}

/** `.acct-cam`: a raised 36 dp circle with the camera, a hairline and a shadow. */
@Composable
private fun CameraBadge(modifier: Modifier = Modifier) {
    val colors = NhaTheme.colors
    Box(
        modifier =
            modifier
                .size(BADGE_SIZE)
                .then(NhaTheme.shadows.sm.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(CircleShape, shadow) })
                .clip(CircleShape)
                .background(colors.popover)
                .border(NhaBorderWidth.borderWidth, colors.borderStrong, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon = Res.drawable.ic_camera, contentDescription = null, size = NhaSpacing.space5, tint = colors.foreground)
    }
}

/**
 * The display name, edited in a text field of its own and reported through [onDisplayNameChange]; a new
 * [displayName] from outside, such as after "Discard" or a reload, replaces the text.
 */
@Composable
internal fun DisplayNameField(
    displayName: String,
    valid: Boolean,
    onDisplayNameChange: (String) -> Unit,
) {
    val text = rememberTextFieldState(displayName)
    val currentDisplayName by rememberUpdatedState(displayName)
    val currentOnChange by rememberUpdatedState(onDisplayNameChange)
    LaunchedEffect(displayName) {
        if (text.text.toString() != displayName) text.setTextAndPlaceCursorAtEnd(displayName)
    }
    LaunchedEffect(text) {
        snapshotFlow { text.text.toString() }.collect { if (it != currentDisplayName) currentOnChange(it) }
    }
    Field(
        label = stringResource(Res.string.accounts_fields_display_name),
        error = if (valid) null else stringResource(Res.string.accounts_validation_display_name),
    ) { control ->
        Input(
            state = text,
            field = control,
            inputTransformation = InputTransformation.maxLength(ProfileUiState.DISPLAY_NAME_MAX_LENGTH),
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Done),
        )
    }
}

/**
 * All eight member colours, four to a row, and "Custom colour" below them, as one radio group: the chosen
 * one ringed and ticked. Two members may share a colour, so none is ever left out. "Custom colour" opens
 * the colour picker, starting from the colour now, and a colour picked there comes back as `#rrggbb`.
 */
@Composable
internal fun ColourField(
    colour: String,
    onColourChange: (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val picker = rememberBottomSheetState()
    val custom = colour.takeIf { Rgb.parse(it) != null }
    Field(label = stringResource(Res.string.common_colours_label)) {
        Column(
            modifier = Modifier.offset(x = -SWATCH_INSET).selectableGroup(),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
        ) {
            memberColours.chunked(COLOURS_PER_ROW).forEach { row ->
                Row(horizontalArrangement = Arrangement.spacedBy(SWATCH_GAP)) {
                    row.forEach { name ->
                        key(name) {
                            ColourSwatch(
                                name = name,
                                label = stringResource(colourName(name)),
                                selected = name == colour,
                                onClick = { onColourChange(name) },
                            )
                        }
                    }
                }
            }
            val customLabel = stringResource(Res.string.common_colours_custom)
            // Opened in full, so the code field and "Use this colour" show under the square.
            val openPicker: () -> Unit = { scope.launch { picker.expand() } }
            if (custom != null) {
                ColourSwatch(name = custom, label = customLabel, selected = true, onClick = openPicker)
            } else {
                NewColourSwatch(label = customLabel, onClick = openPicker)
            }
        }
    }
    ColourPickerSheet(state = picker, initial = memberColor(colour).color.toRgb(), onColourChosen = onColourChange)
}

/** "Custom colour" before one is picked: a palette in a hairline circle, as [ColourSwatch] is laid out. */
@Composable
private fun NewColourSwatch(
    label: String,
    onClick: () -> Unit,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    Box(
        modifier =
            Modifier
                .size(NhaSpacing.space12)
                .selectable(
                    selected = false,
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
                    .size(SWATCH_RING)
                    .nhaFocusRing(interactionSource, CircleShape)
                    .padding(NhaSpacing.space1)
                    .clip(CircleShape)
                    .background(colors.card)
                    .border(NhaBorderWidth.borderWidth, colors.borderStrong, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon = Res.drawable.ic_palette, contentDescription = null, size = NhaSpacing.space5, tint = colors.mutedForeground)
        }
    }
}

/** `.acct-sw`: a 36 dp circle in the colour in a 48 dp target; chosen, a ring around it and a tick. */
@Composable
internal fun ColourSwatch(
    name: String,
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val colors = NhaTheme.colors
    val color = memberColor(name)
    val interactionSource = remember { MutableInteractionSource() }
    Box(
        modifier =
            Modifier
                .size(NhaSpacing.space12)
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
                    .size(SWATCH_RING)
                    .nhaFocusRing(interactionSource, CircleShape)
                    .then(if (selected) Modifier.border(NhaSpacing.space0Point5, color.color, CircleShape) else Modifier)
                    .padding(NhaSpacing.space1)
                    .clip(CircleShape)
                    .background(color.color),
            contentAlignment = Alignment.Center,
        ) {
            if (selected) Icon(icon = Res.drawable.ic_check, contentDescription = null, size = NhaSpacing.space5, tint = colors.background)
        }
    }
}

/**
 * A top bar's text action, such as "Save changes": text only, as the design's ghost button, in the
 * disabled text colour while not [enabled].
 */
@Composable
internal fun TextAction(
    text: String,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val shape = RoundedCornerShape(NhaRadius.md)
    UnstyledButton(
        onClick = onClick,
        enabled = enabled,
        interactionSource = interactionSource,
        contentPadding = PaddingValues(horizontal = NhaSpacing.space3Point5, vertical = NhaSpacing.space2),
        modifier =
            Modifier
                .heightIn(min = MinimumTouchTarget)
                .nhaFocusRing(interactionSource, shape)
                .clip(shape)
                .background(if (enabled && pressed) colors.accentPressed else colors.card),
    ) {
        Text(
            text = text,
            style = NhaTheme.typography.body,
            fontWeight = NhaFontWeight.weightMedium,
            color = if (enabled) colors.foreground else colors.disabledForeground,
        )
    }
}

/** A language of the app by its own name, as the web lists them. */
@Composable
internal fun languageName(language: String): String =
    when (language) {
        "en" -> stringResource(Res.string.common_languages_en)
        "pl" -> stringResource(Res.string.common_languages_pl)
        else -> language
    }

/** "3 May", or "3 May 1990" with the year. */
@Composable
internal fun birthdayText(birthday: Birthday): String {
    val dayAndMonth =
        stringResource(
            Res.string.mobile_notifications_day_and_month,
            birthday.day.toString(),
            stringResource(monthName(Month(birthday.month))),
        )
    return birthday.year?.let { "$dayAndMonth $it" } ?: dayAndMonth
}

/** The member colour's name, as `common.colours`. */
internal fun colourName(colour: String): StringResource =
    when (colour) {
        "red" -> Res.string.common_colours_red
        "orange" -> Res.string.common_colours_orange
        "yellow" -> Res.string.common_colours_yellow
        "green" -> Res.string.common_colours_green
        "blue" -> Res.string.common_colours_blue
        "violet" -> Res.string.common_colours_violet
        "pink" -> Res.string.common_colours_pink
        else -> Res.string.common_colours_teal
    }

/** This year where the member is, the newest a birthday's year can be. */
internal fun currentYear(): Int =
    Clock.System
        .now()
        .toLocalDateTime(TimeZone.currentSystemDefault())
        .year

private const val COLOURS_PER_ROW = 4

// The design's swatch grid: 48 dp targets 20 dp apart, pulled 6 dp left so the circles line up with the
// field's edge. No spacing token is 6 or 36.
private val SWATCH_GAP = NhaSpacing.space5
private val SWATCH_SIZE = 36.dp
private val SWATCH_INSET = NhaSpacing.space1Point5

// The chosen ring: 2 dp of the background, then 2 dp of the colour, around the 36 dp circle.
private val SWATCH_RING = SWATCH_SIZE + NhaSpacing.space1 * 2

// `.acct-cam`: 36 dp, 10 dp past the photo's right edge and 6 dp past its bottom.
private val BADGE_SIZE = 36.dp
private val BADGE_OVERHANG_X = 10.dp
private val BADGE_OVERHANG_Y = NhaSpacing.space1Point5
