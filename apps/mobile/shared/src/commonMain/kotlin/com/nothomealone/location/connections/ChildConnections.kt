package com.nothomealone.location.connections

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.ConnectionsChoice
import com.nothomealone.location.data.LocationRepository
import com.nothomealone.location.data.UnknownBecause
import com.nothomealone.modules.ChildSettings
import com.nothomealone.modules.ChildSettingsSlot
import com.nothomealone.modules.ModulePermission
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.ic_eye
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_plug
import com.nothomealone.resources.location_connections_know_child_learn_no_place
import com.nothomealone.resources.location_connections_know_child_learn_place
import com.nothomealone.resources.location_connections_know_child_learn_places
import com.nothomealone.resources.location_connections_know_child_load_failed
import com.nothomealone.resources.location_connections_know_child_nobody_asks
import com.nothomealone.resources.location_connections_know_child_nobody_asks_off
import com.nothomealone.resources.location_connections_know_child_sees_it
import com.nothomealone.resources.location_connections_know_child_title
import com.nothomealone.resources.location_connections_know_child_unknown_location_off
import com.nothomealone.resources.location_connections_know_child_unknown_location_off_title
import com.nothomealone.resources.location_connections_know_child_unknown_no_place
import com.nothomealone.resources.location_connections_know_child_unknown_no_recent_position
import com.nothomealone.resources.location_connections_know_child_unknown_no_recent_position_title
import com.nothomealone.resources.location_connections_know_child_unknown_view_only
import com.nothomealone.resources.location_connections_know_child_unknown_view_only_title
import com.nothomealone.resources.location_connections_know_retry
import com.nothomealone.resources.location_connections_know_unknown_no_place_title
import com.nothomealone.resources.location_location_switch_of_child_label
import com.nothomealone.resources.location_location_switch_of_child_learn_no_place
import com.nothomealone.resources.location_location_switch_of_child_learn_place
import com.nothomealone.resources.location_location_switch_of_child_learn_places
import com.nothomealone.resources.location_location_switch_of_child_load_failed
import com.nothomealone.resources.location_location_switch_of_child_sees_it
import com.nothomealone.resources.location_name
import com.nothomealone.states.RefreshOnReturn
import com.nothomealone.ui.components.CalloutRow
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.NoteRow
import com.nothomealone.ui.components.OptionSwitchRow
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/** Location's part of a Child's page: whether connections may know which places a Child without control is at. */
internal object ChildConnections : ChildSettingsSlot {
    override val needs: ModulePermission = ModulePermission.View

    @Composable
    override fun settingsOf(
        childId: String,
        name: String,
    ): ChildSettings {
        val viewModel: ConnectionsChoiceViewModel = koinViewModel(key = "location-connections-$childId") { parametersOf(childId) }
        val uiState by viewModel.uiState.collectAsStateWithLifecycle()
        val repository: LocationRepository = koinInject()
        val sharing by repository.sharing.collectAsStateWithLifecycle(LoadState.Loading)
        RefreshOnReturn(viewModel) { viewModel.refresh() }
        return ChildSettings(refresh = viewModel::refresh) {
            // Until it is known which words are right.
            if (sharing != LoadState.Loading) {
                ChildConnectionsRows(
                    uiState = uiState,
                    name = name,
                    oneSwitch = (sharing as? LoadState.Content)?.data?.location != null,
                    onChange = viewModel::onChange,
                    onRetry = viewModel::refresh,
                )
            }
        }
    }
}

/**
 * The switch about [name], who learns what, and what they are told now. Nothing while it loads, as a Child who decides
 * alone has no such choice and the section would only come and go. On a server with the [oneSwitch] it speaks of
 * integrations, and only while something connected asks for it (docs/location/decisions/0012-one-location-switch.md).
 */
@Composable
internal fun ChildConnectionsRows(
    uiState: ConnectionsChoiceUiState,
    name: String,
    oneSwitch: Boolean = false,
    onChange: (Boolean) -> Unit = {},
    onRetry: suspend () -> Unit = {},
) {
    val choice = uiState.known
    if (!uiState.offered || (oneSwitch && choice?.connections?.isEmpty() == true)) return
    SectionTitle(stringResource(Res.string.location_name))
    if (choice == null) {
        val scope = rememberCoroutineScope()
        ScreenRow(
            title =
                stringResource(
                    if (oneSwitch) {
                        Res.string.location_location_switch_of_child_load_failed
                    } else {
                        Res.string.location_connections_know_child_load_failed
                    },
                    name,
                ),
            supporting = stringResource(Res.string.location_connections_know_retry),
            lead = { Icon(Res.drawable.ic_plug, contentDescription = null, tint = NhaTheme.colors.foreground) },
            wrap = true,
            onClick = { scope.launch { onRetry() } },
        )
        return
    }
    OptionSwitchRow(
        text =
            stringResource(
                if (oneSwitch) Res.string.location_location_switch_of_child_label else Res.string.location_connections_know_child_title,
                name,
            ),
        icon = Res.drawable.ic_plug,
        checked = choice.mayKnow,
        onCheckedChange = onChange,
        supporting =
            if (oneSwitch) {
                "${integrationsLearnOfChildText(
                    choice,
                    name,
                )} ${stringResource(Res.string.location_location_switch_of_child_sees_it, name)}"
            } else {
                "${childLearnText(choice, name)} ${stringResource(Res.string.location_connections_know_child_sees_it, name)}"
            },
        modifier = Modifier.testTag("location-child-connections"),
    )
    uiState.failure?.let { PanelError(stringResource(saveFailureText(it, choice))) }
    // What was loaded before a failed load may no longer be what they are told.
    val current = (uiState.choice as? LoadState.Content)?.staleError == null
    // With the switch its text says already that no place is ticked.
    val said = oneSwitch && choice.unknownBecause == UnknownBecause.NoPlaceTicked
    if (choice.mayKnow && choice.connections.isNotEmpty() && current && !said) ChildToldNow(choice, name)
}

/** What integrations learn of [name]: only whether they are at the ticked places, named. */
@Composable
private fun integrationsLearnOfChildText(
    choice: ConnectionsChoice,
    name: String,
): String {
    val places = placeNames(choice.places.map { it.name })
    return when (choice.places.size) {
        0 -> stringResource(Res.string.location_location_switch_of_child_learn_no_place, name)
        1 -> stringResource(Res.string.location_location_switch_of_child_learn_place, name, places)
        else -> stringResource(Res.string.location_location_switch_of_child_learn_places, name, places)
    }
}

/** Which connections learn whether [name] is at which places; or that nothing asks. */
@Composable
private fun childLearnText(
    choice: ConnectionsChoice,
    name: String,
): String {
    val asking = choice.connections.size
    if (asking == 0) {
        return if (choice.mayKnow) {
            stringResource(Res.string.location_connections_know_child_nobody_asks)
        } else {
            stringResource(Res.string.location_connections_know_child_nobody_asks_off, name)
        }
    }
    val connections = connectionNames(choice)
    val places = placeNames(choice.places.map { it.name })
    return when (choice.places.size) {
        0 -> pluralStringResource(Res.plurals.location_connections_know_child_learn_no_place, asking, connections, name)
        1 -> pluralStringResource(Res.plurals.location_connections_know_child_learn_place, asking, connections, name, places)
        else -> pluralStringResource(Res.plurals.location_connections_know_child_learn_places, asking, connections, name, places)
    }
}

/** What connections are told of [name] now, or why that is "unknown". */
@Composable
private fun ChildToldNow(
    choice: ConnectionsChoice,
    name: String,
) {
    when (choice.unknownBecause) {
        null -> {
            toldNowNote(choice)?.let { NoteRow(it, Res.drawable.ic_map_pin) }
        }

        UnknownBecause.NoPlaceTicked -> {
            WhyUnknown(
                title = stringResource(Res.string.location_connections_know_unknown_no_place_title),
                text = stringResource(Res.string.location_connections_know_child_unknown_no_place),
                icon = Res.drawable.ic_map_pin,
            )
        }

        UnknownBecause.ViewOnly -> {
            WhyUnknown(
                title = stringResource(Res.string.location_connections_know_child_unknown_view_only_title, name),
                text = stringResource(Res.string.location_connections_know_child_unknown_view_only, name),
                icon = Res.drawable.ic_eye,
            )
        }

        UnknownBecause.LocationOff -> {
            WhyUnknown(
                title = stringResource(Res.string.location_connections_know_child_unknown_location_off_title, name),
                text = stringResource(Res.string.location_connections_know_child_unknown_location_off),
                icon = Res.drawable.ic_map_pin,
            )
        }

        // The others are only for a member who doesn't share, which a Child without control always does.
        else -> {
            WhyUnknown(
                title = stringResource(Res.string.location_connections_know_child_unknown_no_recent_position_title, name),
                text = stringResource(Res.string.location_connections_know_child_unknown_no_recent_position, name),
                icon = Res.drawable.ic_clock,
            )
        }
    }
}

@Composable
private fun WhyUnknown(
    title: String,
    text: String,
    icon: DrawableResource,
) = CalloutRow(title = title, text = text) { Icon(icon, contentDescription = null, tint = NhaTheme.colors.mutedForeground) }
