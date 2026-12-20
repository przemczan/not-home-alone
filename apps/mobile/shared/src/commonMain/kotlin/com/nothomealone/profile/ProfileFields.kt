package com.nothomealone.profile

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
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
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_fields_display_name
import com.nothomealone.resources.accounts_profile_birthday_label
import com.nothomealone.resources.accounts_profile_delete_account_title
import com.nothomealone.resources.accounts_profile_email_label
import com.nothomealone.resources.accounts_profile_email_none
import com.nothomealone.resources.accounts_profile_email_not_confirmed
import com.nothomealone.resources.accounts_profile_language_family_default
import com.nothomealone.resources.accounts_profile_language_label
import com.nothomealone.resources.accounts_profile_mobile_birthday_not_set
import com.nothomealone.resources.accounts_profile_mobile_change_photo
import com.nothomealone.resources.accounts_profile_mobile_delete_account_supporting
import com.nothomealone.resources.accounts_profile_mobile_language_for_notifications
import com.nothomealone.resources.accounts_profile_time_zone_family_named
import com.nothomealone.resources.accounts_profile_time_zone_label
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
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.ic_palette
import com.nothomealone.resources.mobile_notifications_day_and_month
import com.nothomealone.shell.memberColor
import com.nothomealone.today.monthName
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.BadgeTone
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.ListRowChevron
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.Rgb
import com.nothomealone.ui.theme.nhaFocusRing
import com.nothomealone.ui.theme.toRgb
import kotlinx.coroutines.launch
import kotlinx.datetime.Month
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.decodeToImageBitmap
import org.jetbrains.compose.resources.stringResource

/**
 * The 96 dp photo with the camera badge at its corner, one "Change photo" button: the new photo while it
 * uploads (with a spinner) and until the profile shows it, else the avatar or the initials in the colour.
 */
@Composable
internal fun ProfilePhoto(
    uiState: ProfileUiState,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    ProfilePhoto(
        name = uiState.displayName,
        colour = uiState.colour,
        photoUrl = uiState.avatarPhotoUrl,
        pendingJpeg = uiState.pendingPhoto,
        uploading = uiState.progress.pendingPhoto?.uploading == true,
        onClick = onClick,
        modifier = modifier,
    )
}

/** [ProfilePhoto] for anyone's profile, such as a member's an admin edits (design 14.4). */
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
 * The email, language, time zone and birthday rows, each opening its dialog or sheet. The email row shows
 * the confirmed address, and under it one waiting to be confirmed, marked "Not confirmed".
 */
@Composable
internal fun ProfileSettingsCard(
    profile: Profile,
    onOpenEmail: () -> Unit,
    onOpenLanguage: () -> Unit,
    onOpenTimeZone: () -> Unit,
    onOpenBirthday: () -> Unit,
) {
    val pending = profile.pendingEmail
    Card(modifier = Modifier.fillMaxWidth()) {
        ListRow(
            title = stringResource(Res.string.accounts_profile_email_label),
            supportingText = profile.email ?: stringResource(Res.string.accounts_profile_email_none),
            supporting =
                pending?.let {
                    { PendingEmailLine(address = it.address, modifier = Modifier.padding(top = NhaSpacing.space1)) }
                },
            trailing = { ListRowChevron() },
            onClick = onOpenEmail,
        )
        RowDivider()
        ListRow(
            title = stringResource(Res.string.accounts_profile_language_label),
            supportingText =
                profile.language?.let {
                    stringResource(Res.string.accounts_profile_mobile_language_for_notifications, languageName(it))
                } ?: stringResource(Res.string.accounts_profile_language_family_default),
            trailing = { ListRowChevron() },
            onClick = onOpenLanguage,
        )
        RowDivider()
        ListRow(
            title = stringResource(Res.string.accounts_profile_time_zone_label),
            supportingText = profile.timeZone ?: stringResource(Res.string.accounts_profile_time_zone_family_named, profile.familyTimeZone),
            trailing = { ListRowChevron() },
            onClick = onOpenTimeZone,
        )
        RowDivider()
        ListRow(
            title = stringResource(Res.string.accounts_profile_birthday_label),
            supportingText =
                profile.birthday?.let { birthdayText(it) } ?: stringResource(Res.string.accounts_profile_mobile_birthday_not_set),
            trailing = { ListRowChevron() },
            onClick = onOpenBirthday,
        )
    }
}

/** An address waiting to be confirmed, marked "Not confirmed", which wraps under it when there is no room. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun PendingEmailLine(
    address: String,
    modifier: Modifier = Modifier,
    style: TextStyle = NhaTheme.typography.bodySm,
) {
    FlowRow(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
        itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        Text(text = address, style = style, color = NhaTheme.colors.foreground)
        Badge(text = stringResource(Res.string.accounts_profile_email_not_confirmed), tone = BadgeTone.Warning)
    }
}

/** Deleting the account, which stays on the web. Parents manage their Children in Settings › Members. */
@Composable
internal fun DeleteAccountCard(onOpenDeleteAccount: () -> Unit) {
    Card(modifier = Modifier.fillMaxWidth()) {
        ListRow(
            title = stringResource(Res.string.accounts_profile_delete_account_title),
            supportingText = stringResource(Res.string.accounts_profile_mobile_delete_account_supporting),
            trailing = {
                Icon(
                    icon = Res.drawable.ic_external_link,
                    contentDescription = null,
                    size = NhaSpacing.space5,
                    tint = NhaTheme.colors.subtleForeground,
                )
            },
            onClick = onOpenDeleteAccount,
        )
    }
}

/** The hairline between a card's rows. */
@Composable
private fun RowDivider() {
    Box(modifier = Modifier.fillMaxWidth().height(NhaBorderWidth.borderWidth).background(NhaTheme.colors.borderSubtle))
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

internal const val COLOURS_PER_ROW = 4
internal const val COLOUR_ROWS = 2

// The design's swatch grid: 48 dp targets 20 dp apart, pulled 6 dp left so the circles line up with the
// field's edge. No spacing token is 6 or 36.
internal val SWATCH_GAP = NhaSpacing.space5
internal val SWATCH_SIZE = 36.dp
private val SWATCH_INSET = NhaSpacing.space1Point5

// The chosen ring: 2 dp of the background, then 2 dp of the colour, around the 36 dp circle.
private val SWATCH_RING = SWATCH_SIZE + NhaSpacing.space1 * 2

// `.acct-cam`: 36 dp, 10 dp past the photo's right edge and 6 dp past its bottom.
private val BADGE_SIZE = 36.dp
private val BADGE_OVERHANG_X = 10.dp
private val BADGE_OVERHANG_Y = NhaSpacing.space1Point5
