package com.nothomealone.location.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.nothomealone.location.LocationRoute
import com.nothomealone.location.ui.map.LocationMap
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_name
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.TabRootTopBar
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/**
 * Docs/location/design/redesign.html B.1: Location's root, opened from More or a link, with no tabs: the family map
 * full screen under the top bar, with the place's card or Your location open as [route] says.
 */
@Composable
fun LocationScreen(
    route: LocationRoute,
    navigator: ShellNavigator,
) {
    LocationRoot {
        LocationMap(
            navigator = navigator,
            placeId = route.placeId,
            placeAdded = route.placeAdded,
            yourLocationOpen = route.yourLocationOpen,
        )
    }
}

/** Location's top bar, "Location" as every root's, with [content], the map, filling the rest. */
@Composable
internal fun LocationRoot(
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TabRootTopBar(title = stringResource(Res.string.location_name))
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) { content() }
    }
}
