package com.nothomealone.location.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.location.LocationTab
import com.nothomealone.location.places.LocationPlacesTab
import com.nothomealone.location.sharing.LocationSharingTab
import com.nothomealone.location.ui.map.LocationMapTab
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_name
import com.nothomealone.resources.location_tabs_map
import com.nothomealone.resources.location_tabs_places
import com.nothomealone.resources.location_tabs_sharing
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.TabRootTopBar
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/** Location's root, opened from More (design 1), on [initialTab]: the family map, the places or the member's own sharing. */
@Composable
fun LocationScreen(
    initialTab: LocationTab,
    navigator: ShellNavigator,
) {
    var tab by rememberSaveable { mutableStateOf(initialTab) }
    LocationRoot(tab = tab, onTabChosen = { tab = it }) { shown ->
        when (shown) {
            LocationTab.Map -> LocationMapTab(navigator = navigator, onShareMyLocation = { tab = LocationTab.Sharing })
            LocationTab.Places -> LocationPlacesTab(navigator = navigator)
            LocationTab.Sharing -> LocationSharingTab(navigator = navigator)
        }
    }
}

/** Location's top bar and its tabs, with [content] drawing the [tab] shown under them. */
@Composable
internal fun LocationRoot(
    tab: LocationTab,
    onTabChosen: (LocationTab) -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable (LocationTab) -> Unit,
) {
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TabRootTopBar(title = stringResource(Res.string.location_name))
        LocationTabs(tab = tab, onTabChosen = onTabChosen)
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) { content(tab) }
    }
}

/** Map, Places and Sharing (design 4.1). */
@Composable
private fun LocationTabs(
    tab: LocationTab,
    onTabChosen: (LocationTab) -> Unit,
) {
    val labels =
        mapOf(
            LocationTab.Map to stringResource(Res.string.location_tabs_map),
            LocationTab.Places to stringResource(Res.string.location_tabs_places),
            LocationTab.Sharing to stringResource(Res.string.location_tabs_sharing),
        )
    SegmentedControl(
        options = LocationTab.entries,
        selected = tab,
        onSelectedChange = onTabChosen,
        optionLabel = { labels.getValue(it) },
        modifier =
            Modifier
                .fillMaxWidth()
                .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space2, bottom = NhaSpacing.space2)
                .testTag("location-tabs"),
    )
}
