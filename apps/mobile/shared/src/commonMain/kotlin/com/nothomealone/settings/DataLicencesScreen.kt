package com.nothomealone.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_settings_mobile_data_licences
import com.nothomealone.resources.accounts_settings_mobile_data_licences_osm
import com.nothomealone.resources.accounts_settings_mobile_data_licences_osm_text
import com.nothomealone.resources.accounts_settings_mobile_data_licences_protomaps
import com.nothomealone.resources.accounts_settings_mobile_data_licences_protomaps_text
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject

internal const val OPENSTREETMAP_COPYRIGHT_URL = "https://www.openstreetmap.org/copyright"
internal const val PROTOMAPS_URL = "https://protomaps.com"

/** About › Data licences: where the map's data comes from, each opening its page in a Custom Tab. */
@Composable
internal fun DataLicencesScreen(
    navigator: ShellNavigator,
    browserLauncher: BrowserLauncher = koinInject(),
) {
    DataLicencesContent(
        onBack = navigator::back,
        onOpen = { browserLauncher.openInTab(it) },
    )
}

/** OpenStreetMap's credit and licence, then Protomaps, whose basemap the map draws. */
@Composable
internal fun DataLicencesContent(
    onBack: () -> Unit,
    onOpen: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title = stringResource(Res.string.accounts_settings_mobile_data_licences),
            navigation = { TopBarBackButton(onClick = onBack) },
            modifier = Modifier.fillMaxWidth(),
        )
        Column(
            modifier =
                Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .windowInsetsPadding(WindowInsets.navigationBars)
                    .padding(NhaSpacing.space4),
        ) {
            SettingsCard {
                ListRow(
                    title = stringResource(Res.string.accounts_settings_mobile_data_licences_osm),
                    supportingText = stringResource(Res.string.accounts_settings_mobile_data_licences_osm_text),
                    trailing = { OpensWebIcon() },
                    onClick = { onOpen(OPENSTREETMAP_COPYRIGHT_URL) },
                )
                RowDivider()
                ListRow(
                    title = stringResource(Res.string.accounts_settings_mobile_data_licences_protomaps),
                    supportingText = stringResource(Res.string.accounts_settings_mobile_data_licences_protomaps_text),
                    trailing = { OpensWebIcon() },
                    onClick = { onOpen(PROTOMAPS_URL) },
                )
            }
        }
    }
}
