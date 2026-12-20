package com.nothomealone.location.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.intl.Locale
import com.nothomealone.data.cache.LoadState
import com.nothomealone.language.LocalAppLanguage
import com.nothomealone.location.data.MapFlavor
import com.nothomealone.location.data.MapLook
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_map
import com.nothomealone.resources.location_map_not_set_up_body
import com.nothomealone.resources.location_map_not_set_up_title
import com.nothomealone.resources.location_map_set_up_title
import com.nothomealone.resources.location_map_view_load_failed
import com.nothomealone.resources.location_phone_map_set_up_on_web
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/** The map's look as the app is drawn now: dark while the app shows its dark theme, labelled in its language. */
@Composable
fun rememberMapLook(): MapLook {
    val dark = NhaTheme.colors.background.luminance() < HALF
    val language = mapLanguageOf(LocalAppLanguage.current ?: Locale.current.language)
    return remember(dark, language) { MapLook(if (dark) MapFlavor.Dark else MapFlavor.Light, language) }
}

/** The map labels' language, as the map's route takes it: the language's two letters, English otherwise. */
fun mapLanguageOf(language: String): String =
    language.take(2).lowercase().takeIf { code -> code.length == 2 && code.all { it in 'a'..'z' } } ?: "en"

/**
 * Where the family's map goes, in each state of [map]: the muted area while it loads, what failed and "Try
 * again", and until an admin sets the map up, why there is none (design 2.5): a map the [renderers] can't draw
 * yet. On the phone an admin sets it up on the web, so [canSetUpMap] only changes what the message says. The
 * member list stays over it meanwhile.
 */
@Composable
fun FamilyMapArea(
    map: LoadState<FamilyMapSpec>,
    canSetUpMap: Boolean,
    onRetry: suspend () -> Unit,
    renderers: FamilyMapRenderers,
    modifier: Modifier = Modifier,
    content: @Composable (FamilyMapSpec) -> Unit,
) {
    ScreenState(
        state = map,
        errorTitle = stringResource(Res.string.location_map_view_load_failed),
        onRetry = onRetry,
        skeleton = { Box(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.muted).testTag("location-map-loading")) },
        isEmpty = { !renderers.hasMap(it) },
        empty = { MapNotSetUp(canSetUpMap) },
        modifier = modifier.background(NhaTheme.colors.muted),
        content = content,
    )
}

/** Design 2.5: no map until an admin picks the area it covers. */
@Composable
private fun MapNotSetUp(canSetUpMap: Boolean) {
    Box(
        modifier = Modifier.fillMaxSize().background(NhaTheme.colors.muted).padding(top = NhaSpacing.space8),
        contentAlignment = Alignment.TopCenter,
    ) {
        EmptyState(
            icon = Res.drawable.ic_map,
            title = stringResource(if (canSetUpMap) Res.string.location_map_set_up_title else Res.string.location_map_not_set_up_title),
            text =
                stringResource(
                    if (canSetUpMap) Res.string.location_phone_map_set_up_on_web else Res.string.location_map_not_set_up_body,
                ),
            modifier = Modifier.fillMaxWidth().testTag("location-map-not-set-up"),
        )
    }
}

private const val HALF = 0.5f
