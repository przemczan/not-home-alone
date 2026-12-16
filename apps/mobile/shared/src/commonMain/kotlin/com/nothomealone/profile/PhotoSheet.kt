package com.nothomealone.profile

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_profile_avatar_remove
import com.nothomealone.resources.accounts_profile_avatar_title
import com.nothomealone.resources.accounts_profile_mobile_choose_from_gallery
import com.nothomealone.resources.accounts_profile_mobile_take_photo
import com.nothomealone.resources.ic_camera
import com.nothomealone.resources.ic_image
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/**
 * Design 4.2: "Take a photo" and "Choose from gallery", which go on to the crop screen, and "Remove photo"
 * only while there is a photo. Each closes the sheet.
 */
@Composable
internal fun PhotoSheet(
    state: BottomSheetState,
    hasPhoto: Boolean,
    onTakePhoto: () -> Unit,
    onChooseFromGallery: () -> Unit,
    onRemovePhoto: () -> Unit,
) {
    val scope = rememberCoroutineScope()

    fun closeThen(action: () -> Unit) {
        action()
        scope.launch { state.hide() }
    }
    BottomSheet(state = state, onDismiss = {}, title = stringResource(Res.string.accounts_profile_avatar_title)) {
        SheetActionRow(
            icon = Res.drawable.ic_camera,
            title = stringResource(Res.string.accounts_profile_mobile_take_photo),
            onClick = { closeThen(onTakePhoto) },
        )
        SheetActionRow(
            icon = Res.drawable.ic_image,
            title = stringResource(Res.string.accounts_profile_mobile_choose_from_gallery),
            onClick = { closeThen(onChooseFromGallery) },
        )
        if (hasPhoto) {
            SheetActionRow(
                icon = Res.drawable.ic_trash_2,
                title = stringResource(Res.string.accounts_profile_avatar_remove),
                destructive = true,
                onClick = { closeThen(onRemovePhoto) },
            )
        }
    }
}

/**
 * A sheet's action row (`.sheet .row`): the icon and the title, padded as the sheet's title is; a
 * [destructive] one has both in the danger text colour, which ListRow's title can't take.
 */
@Composable
private fun SheetActionRow(
    icon: DrawableResource,
    title: String,
    onClick: () -> Unit,
    destructive: Boolean = false,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val iconTint = if (destructive) colors.destructiveText else colors.mutedForeground
    val textColor = if (destructive) colors.destructiveText else colors.foreground
    UnstyledButton(
        onClick = onClick,
        interactionSource = interactionSource,
        contentAlignment = Alignment.CenterStart,
        contentPadding = PaddingValues(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space14)
                .nhaFocusRing(interactionSource, RectangleShape)
                .background(if (pressed) colors.accentPressed else Color.Transparent),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon = icon, contentDescription = null, tint = iconTint)
            Text(text = title, style = NhaTheme.typography.body, color = textColor)
        }
    }
}
