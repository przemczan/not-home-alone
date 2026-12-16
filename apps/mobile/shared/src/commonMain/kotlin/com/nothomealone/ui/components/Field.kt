package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_circle_alert
import com.nothomealone.resources.mobile_catalogue_field_address
import com.nothomealone.resources.mobile_catalogue_field_error
import com.nothomealone.resources.mobile_catalogue_field_hint
import com.nothomealone.resources.mobile_catalogue_field_invalid_address
import com.nothomealone.resources.mobile_catalogue_field_server_address
import com.nothomealone.resources.mobile_catalogue_input_prefix
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/**
 * What a [Field] hands the control inside it, as the web's `FieldControlProps`: its [label], which
 * names the control for screen readers, and its [error], which they announce as the control's error.
 * Pass it on, as in `Input(field = it, …)`, so the control is found and heard by the field's label.
 */
@Immutable
data class FieldControl(
    val label: String,
    val error: String?,
)

/**
 * A form field on Foundation: the [label] above a control, and the [error] (with an alert icon, in
 * the danger colour) or else the [hint] below it, 6 dp apart, the field's width.
 *
 * The [content] draws the control and receives a [FieldControl] to pass to it: an explicit value
 * rather than a composition local, so a control only takes the field's label and error when the call
 * site says so, and a control nested deeper (a button beside the input) can't pick them up by mistake.
 * [Input] takes it as its `field` parameter: its semantics then hold the label as the content
 * description and the error as its error.
 */
@Composable
fun Field(
    label: String,
    modifier: Modifier = Modifier,
    hint: String? = null,
    error: String? = null,
    content: @Composable (FieldControl) -> Unit,
) {
    val colors = NhaTheme.colors
    val typography = NhaTheme.typography
    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5),
    ) {
        Text(text = label, style = typography.label, color = colors.foreground)
        content(FieldControl(label = label, error = error))
        if (error != null) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5),
                verticalAlignment = Alignment.Top,
            ) {
                Icon(
                    icon = Res.drawable.ic_circle_alert,
                    contentDescription = null,
                    size = NhaSpacing.space4Point5,
                    tint = colors.destructiveText,
                )
                Text(text = error, style = typography.bodySm, color = colors.destructiveText)
            }
        } else if (hint != null) {
            Text(text = hint, style = typography.bodySm, color = colors.mutedForeground)
        }
    }
}

/** A field with a hint and a field with an error around an [Input], as on the design's board. */
@Composable
internal fun FieldSamples() {
    val address = rememberTextFieldState(stringResource(Res.string.mobile_catalogue_field_address))
    val invalid = rememberTextFieldState(stringResource(Res.string.mobile_catalogue_field_invalid_address))
    val label = stringResource(Res.string.mobile_catalogue_field_server_address)
    val prefix = stringResource(Res.string.mobile_catalogue_input_prefix)
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4)) {
        Field(label = label, hint = stringResource(Res.string.mobile_catalogue_field_hint)) {
            Input(state = address, field = it, prefix = prefix)
        }
        Field(label = label, error = stringResource(Res.string.mobile_catalogue_field_error)) {
            Input(state = invalid, field = it, prefix = prefix)
        }
    }
}

@Preview
@Composable
private fun FieldPreview() {
    ComponentPreview { FieldSamples() }
}
