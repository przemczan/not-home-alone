package com.nothomealone.settings

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_settings_mobile_data_licences
import com.nothomealone.resources.accounts_settings_mobile_data_licences_osm
import com.nothomealone.resources.accounts_settings_mobile_data_licences_osm_text
import com.nothomealone.resources.accounts_settings_mobile_data_licences_protomaps
import com.nothomealone.resources.accounts_settings_mobile_data_licences_protomaps_text
import com.nothomealone.resources.accounts_settings_mobile_find_map_data
import com.nothomealone.resources.accounts_settings_mobile_map_data_status
import com.nothomealone.resources.accounts_settings_mobile_no_map_data_matches
import com.nothomealone.resources.ic_layout_grid
import com.nothomealone.resources.ic_map
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.text.isFoundBy
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SettingRow
import com.nothomealone.ui.components.foundPanel
import com.nothomealone.ui.components.rememberFindText
import com.nothomealone.ui.components.screenPanel
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject

internal const val OPENSTREETMAP_COPYRIGHT_URL = "https://www.openstreetmap.org/copyright"
internal const val PROTOMAPS_URL = "https://protomaps.com"

/** A source of the map's data, its [text] on what of it is used and how it is licensed, and its page at [url]. */
private enum class MapDataSource(
    val title: StringResource,
    val text: StringResource,
    val icon: DrawableResource,
    val url: String,
) {
    OpenStreetMap(
        Res.string.accounts_settings_mobile_data_licences_osm,
        Res.string.accounts_settings_mobile_data_licences_osm_text,
        Res.drawable.ic_map,
        OPENSTREETMAP_COPYRIGHT_URL,
    ),
    Protomaps(
        Res.string.accounts_settings_mobile_data_licences_protomaps,
        Res.string.accounts_settings_mobile_data_licences_protomaps_text,
        Res.drawable.ic_layout_grid,
        PROTOMAPS_URL,
    ),
}

/** About › Map data: where the map's data comes from, each opening from the dock with its page on the web. */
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
) {
    var opened by remember { mutableStateOf<MapDataSource?>(null) }
    val find = rememberFindText()
    ScreenLayout(
        title = stringResource(Res.string.accounts_settings_mobile_data_licences),
        status = ScreenStatus(stringResource(Res.string.accounts_settings_mobile_map_data_status)),
        onBack = onBack,
        dock = { dock ->
            Dock(
                state = dock,
                panel =
                    screenPanel {
                        opened?.let { sourcePanel(it, onOpen, onClose = { opened = null }) }
                            ?: if (find.open) foundSourcesPanel(find, onPick = { opened = it }) else null
                    },
            ) {
                DockFieldRow(
                    state = find.input,
                    onFocus = find::reopen,
                    placeholder = stringResource(Res.string.accounts_settings_mobile_find_map_data),
                )
            }
        },
    ) { padding ->
        Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
            MapDataSource.entries.forEach { source -> SourceRow(source, onClick = { opened = source }) }
        }
    }
}

@Composable
private fun SourceRow(
    source: MapDataSource,
    onClick: () -> Unit,
) {
    SettingRow(
        text = stringResource(source.title),
        icon = source.icon,
        supporting = stringResource(source.text),
        onClick = onClick,
    )
}

@Composable
private fun foundSourcesPanel(
    find: FindText,
    onPick: (MapDataSource) -> Unit,
): DockPanel =
    foundPanel(
        key = "sources-found",
        title = stringResource(Res.string.accounts_settings_mobile_find_map_data),
        find = find,
        found = MapDataSource.entries.filter { stringResource(it.title).isFoundBy(find.text) },
        noMatch = stringResource(Res.string.accounts_settings_mobile_no_map_data_matches),
        onPick = onPick,
    ) { source, onClick -> SourceRow(source, onClick) }

@Composable
private fun sourcePanel(
    source: MapDataSource,
    onOpen: (String) -> Unit,
    onClose: () -> Unit,
): DockPanel =
    licencePanel(
        name = stringResource(source.title),
        licence = null,
        text = stringResource(source.text),
        licenceUrl = null,
        website = source.url,
        onOpen = onOpen,
        onClose = onClose,
    )
