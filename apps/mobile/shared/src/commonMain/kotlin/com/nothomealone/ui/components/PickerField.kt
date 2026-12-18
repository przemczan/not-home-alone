package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource

/**
 * A [Field] whose control looks like an [Input] but is a button showing [value] after [icon], which opens a
 * picker on tap, as a date or time field's system picker (design 9.3). Screen readers hear the label, the
 * value and the error as one button. While not [enabled] it sinks and fades as a disabled input does.
 */
@Composable
internal fun PickerField(
    label: String,
    value: String,
    icon: DrawableResource,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    error: String? = null,
    hint: String? = null,
) {
    Field(label = label, hint = hint, error = error, modifier = modifier) { control ->
        PickerBox(value = value, icon = icon, onClick = onClick, control = control, enabled = enabled)
    }
}

@Composable
private fun PickerBox(
    value: String,
    icon: DrawableResource,
    onClick: () -> Unit,
    control: FieldControl,
    enabled: Boolean,
) {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(NhaRadius.md)
    val interactionSource = remember { MutableInteractionSource() }
    val shadows = if (enabled) NhaTheme.shadows.xs else emptyList()
    UnstyledButton(
        onClick = onClick,
        enabled = enabled,
        role = Role.Button,
        interactionSource = interactionSource,
        contentAlignment = Alignment.CenterStart,
        contentPadding = PaddingValues(horizontal = NhaSpacing.space3Point5, vertical = NhaSpacing.space2),
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.controlLg)
                .semantics {
                    contentDescription = control.label
                    control.error?.let { error(it) }
                }.then(if (enabled) Modifier else Modifier.alpha(DisabledAlpha))
                .then(shadows.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(shape, shadow) })
                .nhaFocusRing(interactionSource, shape)
                .background(if (enabled) colors.card else colors.muted, shape)
                .border(NhaBorderWidth.borderWidth, if (control.error != null) colors.destructive else colors.input, shape),
    ) {
        Row(
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2Point5),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(icon = icon, contentDescription = null, size = NhaSpacing.space5, tint = colors.mutedForeground)
            Text(
                text = value,
                style = NhaTheme.typography.body,
                color = colors.foreground,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}
