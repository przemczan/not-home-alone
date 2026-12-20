package com.nothomealone.location.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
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
import com.nothomealone.resources.location_map_view_load_failed
import com.nothomealone.resources.location_phone_map_set_up_on_web
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.EmptyState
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

/** What [FamilyMapArea] gives the map it draws. */
fun interface FamilyMapAreaScope {
    /** The renderer couldn't load the map: the area says so instead (location-fixes design 4.2). */
    fun onLoadFailed()
}

/**
 * Where the family's map goes, in each state of [map]: the muted area while it loads, what failed and "Try
 * again", and until an admin sets the map up, why there is none (design 2.5): a map the [renderers] can't draw
 * yet. On the phone an admin sets it up on the web, so [canSetUpMap] only changes what the message says. The
 * member list stays over it meanwhile.
 *
 * Once the [content]'s map tells [FamilyMapAreaScope.onLoadFailed], "The map couldn't load" stands in its place
 * (location-fixes design 4.2): for an admin with the source that failed and its Map settings on the web, for anyone else
 * to ask an admin. Its "Try again" draws the map anew and calls [onRetry]. These messages keep to the part
 * [messagePadding] leaves, such as above a sheet.
 */
@Composable
fun FamilyMapArea(
    map: LoadState<FamilyMapSpec>,
    canSetUpMap: Boolean,
    onRetry: suspend () -> Unit,
    renderers: FamilyMapRenderers,
    modifier: Modifier = Modifier,
    messagePadding: PaddingValues = PaddingValues(),
    content: @Composable FamilyMapAreaScope.(FamilyMapSpec) -> Unit,
) {
    val scope = rememberCoroutineScope()
    ScreenState(
        state = map,
        errorTitle = stringResource(Res.string.location_map_view_load_failed),
        onRetry = onRetry,
        skeleton = { Box(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.muted).testTag("location-map-loading")) },
        isEmpty = { !renderers.hasMap(it) },
        empty = { MapNotSetUp(canSetUpMap, messagePadding) },
        modifier = modifier.background(NhaTheme.colors.muted),
    ) { spec ->
        // A newer style, such as after "Try again" or the admin's change, is drawn again whatever the last one did.
        var failed by remember(spec.style) { mutableStateOf(false) }
        if (failed) {
            MapLoadFailed(
                spec = spec,
                canSetUpMap = canSetUpMap,
                onRetry = {
                    failed = false
                    scope.launch { onRetry() }
                },
                padding = messagePadding,
            )
        } else {
            FamilyMapAreaScope { failed = true }.content(spec)
        }
    }
}

/**
 * Location-fixes design 4.2: the map's style didn't load. An admin is told which source failed, as the web says it,
 * and offered the Location settings on the web; anyone else is told to ask an admin. The member list still works.
 */
@Composable
private fun MapLoadFailed(
    spec: FamilyMapSpec,
    canSetUpMap: Boolean,
    onRetry: () -> Unit,
    padding: PaddingValues,
) {
    val uriHandler = LocalUriHandler.current
    MapMessage(padding) {
        EmptyState(
            icon = Res.drawable.ic_map,
            title = stringResource(Res.string.location_map_failed_title),
            text = if (canSetUpMap) failedSourceText(spec.source) else stringResource(Res.string.location_map_failed_ask_admin),
            modifier = Modifier.fillMaxWidth().testTag("location-map-failed"),
            action = {
                val tryAgain = stringResource(Res.string.mobile_states_try_again)
                if (canSetUpMap) {
                    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                        Button(text = tryAgain, onClick = onRetry)
                        Button(
                            text = stringResource(Res.string.location_map_failed_settings),
                            onClick = { uriHandler.openUri(spec.serverOrigin + LOCATION_SETTINGS_PATH) },
                            variant = ButtonVariant.Secondary,
                            leadingIcon = Res.drawable.ic_settings,
                        )
                    }
                } else {
                    Button(text = tryAgain, onClick = onRetry, variant = ButtonVariant.Secondary)
                }
            },
        )
    }
}

/** Which source didn't answer, for an admin: the map file, or the hosted provider, by its name. */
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
                .background(NhaTheme.colors.muted)
                .padding(padding)
                .padding(top = NhaSpacing.space8),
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

/** The family's Location settings on the web, where an admin changes the map (the web's `locationSettingsPath`). */
private const val LOCATION_SETTINGS_PATH = "/location/settings"
