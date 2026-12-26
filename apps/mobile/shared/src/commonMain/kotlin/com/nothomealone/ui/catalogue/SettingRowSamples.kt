package com.nothomealone.ui.catalogue

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_nav_settings
import com.nothomealone.resources.common_theme_label
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_globe
import com.nothomealone.resources.ic_info
import com.nothomealone.resources.ic_shield_alert
import com.nothomealone.resources.ic_sun_moon
import com.nothomealone.resources.logo_mark_light
import com.nothomealone.resources.mobile_catalogue_design_hint
import com.nothomealone.resources.mobile_catalogue_design_link_address
import com.nothomealone.resources.mobile_catalogue_design_link_title
import com.nothomealone.resources.mobile_catalogue_design_list
import com.nothomealone.resources.mobile_catalogue_design_list_status
import com.nothomealone.resources.mobile_catalogue_design_unread_only
import com.nothomealone.resources.mobile_catalogue_theme_auto
import com.nothomealone.resources.mobile_components_input_invalid
import com.nothomealone.ui.components.CodeBox
import com.nothomealone.ui.components.CommandBox
import com.nothomealone.ui.components.CopyRow
import com.nothomealone.ui.components.DockCopyCommandRow
import com.nothomealone.ui.components.DrawnQrCode
import com.nothomealone.ui.components.LineField
import com.nothomealone.ui.components.LineFieldKind
import com.nothomealone.ui.components.QrCodeTile
import com.nothomealone.ui.components.SettingRow
import com.nothomealone.ui.components.SettingSwitchRow
import com.nothomealone.ui.components.WarningRow
import com.nothomealone.ui.components.WorkStepRow
import com.nothomealone.ui.components.WorkStepState
import com.nothomealone.ui.components.rememberCopying
import org.jetbrains.compose.resources.painterResource
import org.jetbrains.compose.resources.stringResource

/** A screen of settings: what needs doing first, a setting with its value, one on the web and a switch; then one line to type, the steps of work, text to copy as it is, and the tile of a QR code. */
@Composable
internal fun SettingRowSamples() {
    val address = stringResource(Res.string.mobile_catalogue_design_link_address)
    val label = stringResource(Res.string.mobile_catalogue_design_link_title)
    var on by remember { mutableStateOf(true) }
    val password = rememberTextFieldState(address)
    val copying = rememberCopying(address)
    PageSample {
        WarningRow(
            title = label,
            text = stringResource(Res.string.mobile_catalogue_design_hint),
            icon = Res.drawable.ic_shield_alert,
            onClick = {},
        )
        SettingRow(
            text = stringResource(Res.string.common_theme_label),
            icon = Res.drawable.ic_sun_moon,
            value = stringResource(Res.string.mobile_catalogue_theme_auto),
            onClick = {},
        )
        SettingRow(
            text = stringResource(Res.string.common_nav_settings),
            icon = Res.drawable.ic_info,
            supporting = address,
            opensWeb = true,
            onClick = {},
        )
        SettingSwitchRow(
            text = stringResource(Res.string.mobile_catalogue_design_unread_only),
            icon = Res.drawable.ic_bell,
            checked = on,
            onCheckedChange = { on = it },
            supporting = stringResource(Res.string.mobile_catalogue_design_list_status),
        )
        SettingSwitchRow(
            text = stringResource(Res.string.mobile_catalogue_design_unread_only),
            icon = Res.drawable.ic_bell,
            checked = false,
            onCheckedChange = {},
            supporting = stringResource(Res.string.mobile_catalogue_design_hint),
            blocked = true,
        )
        WarningRow(title = label, text = address, icon = Res.drawable.ic_shield_alert)
        LineField(state = rememberTextFieldState(address), label = label, kind = LineFieldKind.WebAddress, icon = Res.drawable.ic_globe)
        LineField(
            state = password,
            label = label,
            kind = LineFieldKind.CurrentPassword,
            // Not from the start: an error scrolls the catalogue to itself.
            error = if (password.text.isEmpty()) stringResource(Res.string.mobile_components_input_invalid) else null,
        )
        WorkStepState.entries.forEach { WorkStepRow(title = stringResource(Res.string.mobile_catalogue_design_list), state = it) }
        CodeBox(address)
        CodeBox(codes = List(SAMPLE_CODES) { "abkde-1934$it" }, label = label)
        CopyRow(text = label, copies = address, copied = label, failed = stringResource(Res.string.mobile_components_input_invalid))
        CommandBox(address, copying)
        DockCopyCommandRow(copying)
        // The logo stands in for a code, which loads from an address.
        QrCodeTile { Image(painterResource(Res.drawable.logo_mark_light), contentDescription = null, modifier = Modifier.fillMaxSize()) }
        DrawnQrCode(text = address, contentDescription = label)
    }
}

private const val SAMPLE_CODES = 3
