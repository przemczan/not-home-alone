package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicSecureTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.KeyboardActionHandler
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.TextObfuscationMode
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.DpOffset
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_password_reveal_hide
import com.nothomealone.resources.common_password_reveal_show
import com.nothomealone.resources.ic_eye
import com.nothomealone.resources.ic_eye_off
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/**
 * A password field drawn as [Input], with the eye button that shows or hides what was typed (the web's
 * "Show password" and "Hide password"). Autofill sees it as the member's [currentPassword], which password
 * managers fill in, or as a new password, which they offer to save. Inside a [Field], pass its [FieldControl].
 */
@Composable
fun PasswordInput(
    state: TextFieldState,
    modifier: Modifier = Modifier,
    field: FieldControl? = null,
    currentPassword: Boolean = true,
    enabled: Boolean = true,
    keyboardOptions: KeyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
    onKeyboardAction: KeyboardActionHandler? = null,
) {
    val colors = NhaTheme.colors
    val typography = NhaTheme.typography
    val interactionSource = remember { MutableInteractionSource() }
    val focused by interactionSource.collectIsFocusedAsState()
    var revealed by remember { mutableStateOf(false) }
    val shape = RoundedCornerShape(NhaRadius.md)
    val errorMessage = field?.error
    val borderColor =
        when {
            !enabled -> colors.border
            errorMessage != null -> colors.destructive
            focused -> colors.ring
            else -> colors.input
        }
    // As Input's halo: 3 dp in the design, NhaSpacing.space0Point5 the nearest token.
    val halo = Shadow(radius = NhaSpacing.space0, color = colors.ringHalo, spread = NhaSpacing.space0Point5, offset = DpOffset.Zero)
    val shadows =
        when {
            enabled && focused && errorMessage == null -> listOf(halo)
            !enabled -> emptyList()
            else -> NhaTheme.shadows.xs
        }

    BasicSecureTextField(
        state = state,
        enabled = enabled,
        interactionSource = interactionSource,
        textStyle = typography.body.copy(color = colors.foreground),
        cursorBrush = SolidColor(colors.indicator),
        textObfuscationMode = if (revealed) TextObfuscationMode.Visible else TextObfuscationMode.RevealLastTyped,
        keyboardOptions = keyboardOptions,
        onKeyboardAction = onKeyboardAction,
        modifier =
            modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.controlLg)
                .semantics {
                    contentType = if (currentPassword) ContentType.Password else ContentType.NewPassword
                    field?.label?.let { contentDescription = it }
                    if (errorMessage != null) error(errorMessage)
                }.then(if (enabled) Modifier else Modifier.alpha(DisabledAlpha))
                .then(shadows.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(shape, shadow) })
                .background(if (enabled) colors.card else colors.muted, shape)
                .border(NhaBorderWidth.borderWidth, borderColor, shape),
        decorator = { innerTextField ->
            Row(
                modifier = Modifier.fillMaxWidth().heightIn(min = NhaSpacing.controlLg).padding(start = NhaSpacing.space3Point5),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(modifier = Modifier.weight(1f)) { innerTextField() }
                IconButton(
                    icon = if (revealed) Res.drawable.ic_eye_off else Res.drawable.ic_eye,
                    contentDescription =
                        stringResource(if (revealed) Res.string.common_password_reveal_hide else Res.string.common_password_reveal_show),
                    onClick = { revealed = !revealed },
                    enabled = enabled,
                )
            }
        },
    )
}
