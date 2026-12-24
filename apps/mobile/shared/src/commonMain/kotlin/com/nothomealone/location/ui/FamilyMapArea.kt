package com.nothomealone.location.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.intl.Locale
import com.nothomealone.data.cache.LoadState
import com.nothomealone.language.LocalAppLanguage
import com.nothomealone.location.data.MapFlavor
import com.nothomealone.location.data.MapLook
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.map.MapSource
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_map
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.ic_settings
import com.nothomealone.resources.location_admin_settings_hosted_sources_maptiler_label
import com.nothomealone.resources.location_admin_settings_hosted_sources_openfreemap_label
import com.nothomealone.resources.location_admin_settings_hosted_sources_stadia_label
import com.nothomealone.resources.location_map_failed_ask_admin
import com.nothomealone.resources.location_map_failed_hosted
import com.nothomealone.resources.location_map_failed_hosted_no_key
import com.nothomealone.resources.location_map_failed_map_file
import com.nothomealone.resources.location_map_failed_settings
import com.nothomealone.resources.location_map_failed_title
import com.nothomealone.resources.location_map_not_set_up_body
import com.nothomealone.resources.location_map_not_set_up_title
import com.nothomealone.resources.location_map_set_up_title
import com.nothomealone.resources.location_phone_map_set_up_on_web
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.EmptyMessage
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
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

/** Whether the family's map can't be drawn, which its screen's dock then offers to try again. */
@Stable
class FamilyMapAreaState {
    /** The renderer couldn't load the map (location-fixes design 4.2). */
    var drawFailed by mutableStateOf(false)
        internal set

    /** The tiles the failed map left are cleared before the next one is drawn. */
    internal var clearing by mutableStateOf(false)

    /** Nothing of [map] can be shown until it loads again: "Try again" is the dock's wide button. */
    fun failed(map: LoadState<FamilyMapSpec>): Boolean = map is LoadState.Error || drawFailed

    /** The map is loaded again, so it is drawn from scratch. */
    fun retry() {
        clearing = drawFailed
        drawFailed = false
    }
}

@Composable
fun rememberFamilyMapAreaState(): FamilyMapAreaState = remember { FamilyMapAreaState() }

/**
 * Where the family's map goes, in each state of [map]: the muted area while it loads, what failed, and until an admin
 * sets the map up, why there is none: a map the [renderers] can't draw yet. On the phone an admin sets it up on the
 * web, so [canSetUpMap] only changes what the message says. These messages keep to the part [messagePadding] leaves.
 *
 * The [content]'s map calls the function it is given once it couldn't load. What failed then stands in its place, and
 * the screen's dock offers [FamilyMapDockRow] while [state] has [FamilyMapAreaState.failed].
 */
@Composable
fun FamilyMapArea(
    map: LoadState<FamilyMapSpec>,
    canSetUpMap: Boolean,
    renderers: FamilyMapRenderers,
    modifier: Modifier = Modifier,
    state: FamilyMapAreaState = rememberFamilyMapAreaState(),
    messagePadding: PaddingValues = PaddingValues(),
    content: @Composable (spec: FamilyMapSpec, onLoadFailed: () -> Unit) -> Unit,
) {
    Box(modifier = modifier.fillMaxSize().background(NhaTheme.colors.muted)) {
        when (map) {
            LoadState.Loading -> {
                Box(modifier = Modifier.fillMaxSize().testTag("location-map-loading"))
            }

            is LoadState.Error -> {
                MapMessage(messagePadding) {
                    EmptyMessage(
                        icon = Res.drawable.ic_map,
                        title = stringResource(Res.string.location_map_failed_title),
                        text = stringResource(Res.string.location_map_failed_ask_admin),
                        roomAbove = NhaSpacing.space8,
                        modifier = Modifier.testTag("location-map-error"),
                    )
                }
            }

            is LoadState.Content -> {
                val spec = map.data
                // A newer style, such as after the admin's change, is drawn again whatever the last one did.
                LaunchedEffect(spec.style) { state.drawFailed = false }
                when {
                    !renderers.hasMap(spec) -> {
                        MapNotSetUp(canSetUpMap, messagePadding)
                    }

                    state.drawFailed -> {
                        MapLoadFailed(renderers.failedSourceText(spec), canSetUpMap, messagePadding)
                    }

                    state.clearing -> {
                        LaunchedEffect(Unit) {
                            renderers.forSpec(spec).clearCache()
                            state.clearing = false
                        }
                    }

                    else -> {
                        content(spec) { state.drawFailed = true }
                    }
                }
            }
        }
    }
}

/** The dock's row while the map couldn't load: "Try again", and for an admin the map's settings on the web. */
@Composable
fun FamilyMapDockRow(
    map: LoadState<FamilyMapSpec>,
    state: FamilyMapAreaState,
    canSetUpMap: Boolean,
    onRetry: suspend () -> Unit,
    onOptions: (() -> Unit)?,
) {
    val scope = rememberCoroutineScope()
    val uriHandler = LocalUriHandler.current
    val settings = stringResource(Res.string.location_map_failed_settings)
    val spec = (map as? LoadState.Content)?.data
    DockButtonRow(
        text = stringResource(Res.string.mobile_states_try_again),
        onClick = {
            state.retry()
            scope.launch { onRetry() }
        },
        icon = Res.drawable.ic_refresh_cw,
        onOptions = onOptions,
        secondary =
            spec?.takeIf { canSetUpMap }?.let {
                DockAction(settings, Res.drawable.ic_settings) { uriHandler.openUri(it.serverOrigin + LOCATION_SETTINGS_PATH) }
            },
    )
}

/** The map didn't load: an admin is told which source failed, as the web says it, anyone else to ask an admin. */
@Composable
private fun MapLoadFailed(
    failedSource: String,
    canSetUpMap: Boolean,
    padding: PaddingValues,
) {
    MapMessage(padding) {
        EmptyMessage(
            icon = Res.drawable.ic_map,
            title = stringResource(Res.string.location_map_failed_title),
            text = if (canSetUpMap) failedSource else stringResource(Res.string.location_map_failed_ask_admin),
            roomAbove = NhaSpacing.space8,
            modifier = Modifier.testTag("location-map-failed"),
        )
    }
}

/** Which map didn't answer, for an admin: Google's own, or the source the family's map comes from. */
@Composable
private fun FamilyMapRenderers.failedSourceText(spec: FamilyMapSpec): String =
    if (forSpec(spec).drawsFromStyle) {
        failedSourceText(spec.source)
    } else {
        stringResource(Res.string.location_map_failed_hosted_no_key, GOOGLE_MAPS)
    }

/** The source that didn't answer: the map file, or the hosted provider, by its name. */
@Composable
private fun failedSourceText(source: MapSource): String =
    when (source) {
        MapSource.MapFile -> {
            stringResource(Res.string.location_map_failed_map_file)
        }

        MapSource.OpenFreeMap -> {
            stringResource(
                Res.string.location_map_failed_hosted_no_key,
                stringResource(Res.string.location_admin_settings_hosted_sources_openfreemap_label),
            )
        }

        MapSource.MapTiler -> {
            stringResource(
                Res.string.location_map_failed_hosted,
                stringResource(Res.string.location_admin_settings_hosted_sources_maptiler_label),
            )
        }

        MapSource.Stadia -> {
            stringResource(
                Res.string.location_map_failed_hosted,
                stringResource(Res.string.location_admin_settings_hosted_sources_stadia_label),
            )
        }
    }

/** A message in the map's place, near the top of the part [padding] leaves. */
@Composable
private fun MapMessage(
    padding: PaddingValues,
    content: @Composable () -> Unit,
) {
    Box(
        modifier =
            Modifier
                .fillMaxSize()
                .background(NhaTheme.colors.page)
                .padding(padding),
        contentAlignment = Alignment.TopCenter,
    ) { content() }
}

/** Design 2.5: no map until an admin picks the area it covers. */
@Composable
private fun MapNotSetUp(
    canSetUpMap: Boolean,
    padding: PaddingValues,
) {
    MapMessage(padding) {
        EmptyMessage(
            icon = Res.drawable.ic_map,
            title = stringResource(if (canSetUpMap) Res.string.location_map_set_up_title else Res.string.location_map_not_set_up_title),
            text =
                stringResource(
                    if (canSetUpMap) Res.string.location_phone_map_set_up_on_web else Res.string.location_map_not_set_up_body,
                ),
            roomAbove = NhaSpacing.space8,
            modifier = Modifier.testTag("location-map-not-set-up"),
        )
    }
}

private const val HALF = 0.5f

/** A product's name, which isn't translated. */
private const val GOOGLE_MAPS = "Google Maps"

/** The family's Location settings on the web, where an admin changes the map (the web's `locationSettingsPath`). */
private const val LOCATION_SETTINGS_PATH = "/location/settings"
