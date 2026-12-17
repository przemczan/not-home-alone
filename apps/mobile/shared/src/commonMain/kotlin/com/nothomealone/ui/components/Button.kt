package com.nothomealone.ui.components

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.mobile_catalogue_button_add
import com.nothomealone.resources.mobile_catalogue_button_cancel
import com.nothomealone.resources.mobile_catalogue_button_delete
import com.nothomealone.resources.mobile_catalogue_button_not_now
import com.nothomealone.resources.mobile_catalogue_button_save
import com.nothomealone.resources.mobile_catalogue_button_send
import com.nothomealone.resources.mobile_catalogue_button_sign_in
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.MinimumTouchTarget
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaColors
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.painterResource
import org.jetbrains.compose.resources.stringResource

/** The look of a [Button], as on the web. */
enum class ButtonVariant {
    /** Ink: the screen's main action. */
    Primary,

    /** Ember: one per flow, for the step that matters most. */
    Accent,

    /** A bordered surface: the action beside a primary one, such as Cancel. */
    Secondary,

    /** Text only: a quiet action, such as Not now. */
    Ghost,

    /** Red: an action that deletes or can't be undone. */
    Danger,

    /** Text only, in the danger text colour: a quiet action that can't be undone, such as End all sessions. */
    DangerGhost,
}

/**
 * A button with a text label, an optional [leadingIcon] and an optional [trailingIcon] (such as the
 * external-link arrow of a button that leaves the app), on Unstyled Button: at least 48 dp high,
 * a 16 sp medium label that wraps and grows with the font scale. While not [enabled] it draws the
 * disabled look and screen readers announce it as disabled. While [loading] it is disabled too, with a
 * spinner before its label, such as while what it sent is on its way.
 */
@Composable
fun Button(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    variant: ButtonVariant = ButtonVariant.Primary,
    enabled: Boolean = true,
    leadingIcon: DrawableResource? = null,
    trailingIcon: DrawableResource? = null,
    /** A brand's logo in its own colours before the label, such as Google's "G"; never tinted. */
    leadingLogo: DrawableResource? = null,
    loading: Boolean = false,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val shape = RoundedCornerShape(NhaRadius.md)
    val active = enabled && !loading
    val look = buttonLook(variant, active, pressed, colors)
    val ghost = variant == ButtonVariant.Ghost || variant == ButtonVariant.DangerGhost
    val horizontalPadding = if (ghost) NhaSpacing.space3Point5 else NhaSpacing.space5
    val shadowed = active && variant == ButtonVariant.Secondary
    val shadows = if (shadowed) NhaTheme.shadows.xs else emptyList()

    UnstyledButton(
        onClick = onClick,
        enabled = active,
        role = Role.Button,
        interactionSource = interactionSource,
        contentPadding = PaddingValues(horizontal = horizontalPadding, vertical = NhaSpacing.space2),
        modifier =
            modifier
                .widthIn(min = MinimumTouchTarget)
                .heightIn(min = NhaSpacing.controlLg)
                .then(shadows.fold(Modifier as Modifier) { acc, shadow -> acc.dropShadow(shape, shadow) })
                .nhaFocusRing(interactionSource, shape)
                .clip(shape)
                .background(look.background)
                .border(NhaBorderWidth.borderWidth, look.border, shape),
    ) {
        Row(
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (leadingLogo != null) {
                Image(painter = painterResource(leadingLogo), contentDescription = null, modifier = Modifier.size(NhaSpacing.space5))
            }
            if (loading) {
                // Says "Loading" with the label, so screen readers hear why it waits.
                Spinner()
            } else if (leadingIcon != null) {
                Icon(icon = leadingIcon, contentDescription = null, size = NhaSpacing.space5, tint = look.content)
            }
            Text(
                text = text,
                style = NhaTheme.typography.body,
                fontWeight = NhaFontWeight.weightMedium,
                color = look.content,
                textAlign = TextAlign.Center,
            )
            if (trailingIcon != null) {
                Icon(icon = trailingIcon, contentDescription = null, size = NhaSpacing.space5, tint = look.content)
            }
        }
    }
}

private data class ButtonLook(
    val background: Color,
    val content: Color,
    val border: Color,
)

private fun buttonLook(
    variant: ButtonVariant,
    enabled: Boolean,
    pressed: Boolean,
    colors: NhaColors,
): ButtonLook {
    if (!enabled) return ButtonLook(colors.accentPressed, colors.disabledForeground, Color.Transparent)
    val none = Color.Transparent
    return when (variant) {
        ButtonVariant.Primary -> ButtonLook(if (pressed) colors.primaryPressed else colors.primary, colors.primaryForeground, none)
        ButtonVariant.Accent -> ButtonLook(if (pressed) colors.brandPressed else colors.brand, colors.brandForeground, none)
        ButtonVariant.Secondary -> ButtonLook(if (pressed) colors.accentPressed else colors.card, colors.foreground, colors.borderStrong)
        ButtonVariant.Ghost -> ButtonLook(if (pressed) colors.accentPressed else none, colors.foreground, none)
        ButtonVariant.Danger -> ButtonLook(if (pressed) colors.destructivePressed else colors.destructive, colors.brandForeground, none)
        ButtonVariant.DangerGhost -> ButtonLook(if (pressed) colors.accentPressed else none, colors.destructiveText, none)
    }
}

/** Every [ButtonVariant], one with an icon, and a disabled button, as on the design's component board. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ButtonSamples() {
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        Button(text = stringResource(Res.string.mobile_catalogue_button_save), onClick = {})
        Button(text = stringResource(Res.string.mobile_catalogue_button_sign_in), onClick = {}, variant = ButtonVariant.Accent)
        Button(text = stringResource(Res.string.mobile_catalogue_button_cancel), onClick = {}, variant = ButtonVariant.Secondary)
        Button(text = stringResource(Res.string.mobile_catalogue_button_not_now), onClick = {}, variant = ButtonVariant.Ghost)
        Button(text = stringResource(Res.string.mobile_catalogue_button_delete), onClick = {}, variant = ButtonVariant.Danger)
        Button(
            text = stringResource(Res.string.mobile_catalogue_button_add),
            onClick = {},
            variant = ButtonVariant.Secondary,
            leadingIcon = Res.drawable.ic_plus,
        )
        Button(text = stringResource(Res.string.mobile_catalogue_button_send), onClick = {}, enabled = false)
    }
}

@Preview
@Composable
private fun ButtonPreview() {
    ComponentPreview { ButtonSamples() }
}
