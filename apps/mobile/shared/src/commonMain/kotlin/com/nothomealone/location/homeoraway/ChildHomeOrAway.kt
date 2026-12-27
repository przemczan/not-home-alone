package com.nothomealone.location.homeoraway

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.modules.ChildSettings
import com.nothomealone.modules.ChildSettingsSlot
import com.nothomealone.modules.ModulePermission
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_house_plug
import com.nothomealone.resources.location_home_or_away_child_learn
import com.nothomealone.resources.location_home_or_away_child_load_failed
import com.nothomealone.resources.location_home_or_away_child_nobody_asks
import com.nothomealone.resources.location_home_or_away_child_sees_it
import com.nothomealone.resources.location_home_or_away_child_title
import com.nothomealone.resources.location_home_or_away_retry
import com.nothomealone.resources.location_name
import com.nothomealone.states.RefreshOnReturn
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.OptionSwitchRow
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/** Location's part of a Child's page: whether connections may know when a Child without control is home. */
internal object ChildHomeOrAway : ChildSettingsSlot {
    override val needs: ModulePermission = ModulePermission.View

    @Composable
    override fun settingsOf(
        childId: String,
        name: String,
    ): ChildSettings {
        val viewModel: HomeOrAwayViewModel = koinViewModel(key = "location-home-or-away-$childId") { parametersOf(childId) }
        val uiState by viewModel.uiState.collectAsStateWithLifecycle()
        RefreshOnReturn(viewModel) { viewModel.refresh() }
        return ChildSettings(refresh = viewModel::refresh) {
            ChildHomeOrAwayRows(uiState, name, HomeOrAwayActions(viewModel::onChange, viewModel::refresh))
        }
    }
}

/** The switch about [name], naming the connections that would know; nothing while it loads, or where a Parent has no such choice. */
@Composable
internal fun ChildHomeOrAwayRows(
    uiState: HomeOrAwayUiState,
    name: String,
    actions: HomeOrAwayActions,
) {
    if (!uiState.offered) return
    SectionTitle(stringResource(Res.string.location_name))
    val choice = uiState.known
    if (choice == null) {
        val scope = rememberCoroutineScope()
        ScreenRow(
            title = stringResource(Res.string.location_home_or_away_child_load_failed, name),
            supporting = stringResource(Res.string.location_home_or_away_retry),
            lead = { Icon(Res.drawable.ic_house_plug, contentDescription = null, tint = NhaTheme.colors.foreground) },
            wrap = true,
            onClick = { scope.launch { actions.onRetry() } },
        )
        return
    }
    val told =
        if (choice.connections.isEmpty()) {
            stringResource(Res.string.location_home_or_away_child_nobody_asks, name)
        } else {
            pluralStringResource(Res.plurals.location_home_or_away_child_learn, choice.connections.size, connectionNames(choice))
        }
    OptionSwitchRow(
        text = stringResource(Res.string.location_home_or_away_child_title, name),
        icon = Res.drawable.ic_house_plug,
        checked = choice.connectionsMayKnow,
        onCheckedChange = actions.onChange,
        supporting = "$told ${stringResource(Res.string.location_home_or_away_child_sees_it, name)}",
        modifier = Modifier.testTag("location-child-home-or-away"),
    )
    if (uiState.notSaved) PanelError(stringResource(stillText(choice)))
}
