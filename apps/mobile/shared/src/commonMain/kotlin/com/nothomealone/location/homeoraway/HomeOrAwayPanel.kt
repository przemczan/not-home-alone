package com.nothomealone.location.homeoraway

import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.HomeOrAway
import com.nothomealone.location.data.HomeOrAwayChoice
import com.nothomealone.location.data.UnknownBecause
import com.nothomealone.location.phone.joinNames
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_settings_mobile_off
import com.nothomealone.resources.accounts_settings_mobile_on
import com.nothomealone.resources.ic_circle_help
import com.nothomealone.resources.ic_house
import com.nothomealone.resources.ic_house_plug
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.ic_wifi_off
import com.nothomealone.resources.location_home_or_away_choose_home
import com.nothomealone.resources.location_home_or_away_learn
import com.nothomealone.resources.location_home_or_away_load_failed
import com.nothomealone.resources.location_home_or_away_nobody_asks
import com.nothomealone.resources.location_home_or_away_now_away
import com.nothomealone.resources.location_home_or_away_now_home
import com.nothomealone.resources.location_home_or_away_offline
import com.nothomealone.resources.location_home_or_away_own
import com.nothomealone.resources.location_home_or_away_parent_chooses_home
import com.nothomealone.resources.location_home_or_away_parent_decides
import com.nothomealone.resources.location_home_or_away_retry
import com.nothomealone.resources.location_home_or_away_still_off
import com.nothomealone.resources.location_home_or_away_still_on
import com.nothomealone.resources.location_home_or_away_title
import com.nothomealone.resources.location_home_or_away_told
import com.nothomealone.resources.location_home_or_away_unknown_location_off
import com.nothomealone.resources.location_home_or_away_unknown_no_home
import com.nothomealone.resources.location_home_or_away_unknown_no_recent_position
import com.nothomealone.resources.location_home_or_away_unknown_not_sharing
import com.nothomealone.resources.location_home_or_away_unknown_paused
import com.nothomealone.resources.location_home_or_away_unknown_position_not_precise
import com.nothomealone.resources.location_home_or_away_unknown_shares_with_nobody
import com.nothomealone.resources.location_phone_names_and
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.NoteRow
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionSwitchRow
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PartLoading
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** What the panel's controls do: the map's screen wires them; tests pass only those they follow. */
internal class HomeOrAwayActions(
    val onChange: (Boolean) -> Unit = {},
    /** "Try again" when the choice, or what connections are told now, couldn't load. */
    val onRetry: suspend () -> Unit = {},
)

/** The row that opens [homeOrAwayPanel], with whether connections may know now; nothing where there is no such choice. */
@Composable
internal fun HomeOrAwayRow(
    uiState: HomeOrAwayUiState,
    onClick: () -> Unit,
) {
    if (!uiState.offered) return
    OptionRow(
        text = stringResource(Res.string.location_home_or_away_title),
        icon = Res.drawable.ic_house,
        value = uiState.known?.let { onOrOff(it) },
        onClick = onClick,
    )
}

/**
 * Whether connections may know when the member is home: the switch, what they are told now and, when that is unknown, why,
 * then who is told. A Child without control reads it, and so does anyone while [offline]. With no place marked as Home it
 * leads to the places, where a member who [mayMarkHome] chooses it. Null where there is no such choice.
 */
@Composable
internal fun homeOrAwayPanel(
    uiState: HomeOrAwayUiState,
    offline: Boolean,
    mayMarkHome: Boolean,
    actions: HomeOrAwayActions,
    onPlaces: () -> Unit,
    onClose: () -> Unit,
): DockPanel? {
    val loaded = uiState.choice
    if (loaded is LoadState.Content && loaded.data == null) return null
    val title = stringResource(Res.string.location_home_or_away_title)
    return DockPanel(key = "home-or-away", title = title, onClose = onClose) {
        PanelTitle(title)
        when (loaded) {
            LoadState.Loading -> {
                PartLoading()
            }

            is LoadState.Error -> {
                NotLoaded(actions.onRetry)
            }

            is LoadState.Content -> {
                loaded.data?.let { choice ->
                    Choice(choice, fixed = offline || choice.parentDecides, onChange = actions.onChange)
                    if (uiState.notSaved) PanelError(stringResource(stillText(choice)))
                    if (choice.parentDecides) {
                        NoteRow(stringResource(Res.string.location_home_or_away_parent_decides), Res.drawable.ic_lock)
                    }
                    when {
                        offline -> {
                            NoteRow(stringResource(Res.string.location_home_or_away_offline), Res.drawable.ic_wifi_off)
                        }

                        // What was told when it last loaded may be wrong by now.
                        choice.connectionsMayKnow && loaded.staleError != null -> {
                            NotLoaded(actions.onRetry)
                        }

                        choice.connectionsMayKnow -> {
                            ToldNow(choice, mayMarkHome, onPlaces)
                        }
                    }
                    PanelHint("${stringResource(Res.string.location_home_or_away_learn)} ${toldText(choice)}")
                }
            }
        }
    }
}

@Composable
private fun Choice(
    choice: HomeOrAwayChoice,
    fixed: Boolean,
    onChange: (Boolean) -> Unit,
) {
    val text = stringResource(Res.string.location_home_or_away_own)
    if (fixed) {
        ScreenRow(
            title = text,
            value = onOrOff(choice),
            lead = { Icon(Res.drawable.ic_house_plug, contentDescription = null, tint = NhaTheme.colors.foreground) },
            wrap = true,
        )
    } else {
        OptionSwitchRow(
            text = text,
            icon = Res.drawable.ic_house_plug,
            checked = choice.connectionsMayKnow,
            onCheckedChange = onChange,
            modifier = Modifier.testTag("location-home-or-away"),
        )
    }
}

@Composable
private fun NotLoaded(onRetry: suspend () -> Unit) {
    val scope = rememberCoroutineScope()
    PanelText(stringResource(Res.string.location_home_or_away_load_failed))
    OptionRow(
        text = stringResource(Res.string.location_home_or_away_retry),
        icon = Res.drawable.ic_refresh_cw,
        onClick = { scope.launch { onRetry() } },
    )
}

@Composable
private fun ToldNow(
    choice: HomeOrAwayChoice,
    mayMarkHome: Boolean,
    onPlaces: () -> Unit,
) {
    when (choice.state) {
        HomeOrAway.Home -> {
            NoteRow(stringResource(Res.string.location_home_or_away_now_home), Res.drawable.ic_house)
        }

        HomeOrAway.Away -> {
            NoteRow(stringResource(Res.string.location_home_or_away_now_away), Res.drawable.ic_house)
        }

        HomeOrAway.Unknown -> {
            val because = choice.unknownBecause ?: return
            if (because == UnknownBecause.NoHome) {
                NoteRow(
                    text = stringResource(because.text),
                    icon = Res.drawable.ic_circle_help,
                    supporting =
                        stringResource(
                            if (mayMarkHome) {
                                Res.string.location_home_or_away_choose_home
                            } else {
                                Res.string.location_home_or_away_parent_chooses_home
                            },
                        ),
                    onClick = closeThen(onPlaces),
                )
            } else {
                NoteRow(stringResource(because.text), Res.drawable.ic_circle_help)
            }
        }

        // Just turned on: known once the server answers.
        null -> {}
    }
}

private val UnknownBecause.text: StringResource
    get() =
        when (this) {
            UnknownBecause.NotSharing -> Res.string.location_home_or_away_unknown_not_sharing
            UnknownBecause.Paused -> Res.string.location_home_or_away_unknown_paused
            UnknownBecause.SharesWithNobody -> Res.string.location_home_or_away_unknown_shares_with_nobody
            UnknownBecause.NoHome -> Res.string.location_home_or_away_unknown_no_home
            UnknownBecause.LocationOff -> Res.string.location_home_or_away_unknown_location_off
            UnknownBecause.NoRecentPosition -> Res.string.location_home_or_away_unknown_no_recent_position
            UnknownBecause.PositionNotPrecise -> Res.string.location_home_or_away_unknown_position_not_precise
        }

/** "Told: Home Assistant and Hall lights.", or that nothing asks for it now. */
@Composable
private fun toldText(choice: HomeOrAwayChoice): String =
    if (choice.connections.isEmpty()) {
        stringResource(Res.string.location_home_or_away_nobody_asks)
    } else {
        pluralStringResource(Res.plurals.location_home_or_away_told, choice.connections.size, connectionNames(choice))
    }

/** The connections that would know, as the language lists them. */
@Composable
internal fun connectionNames(choice: HomeOrAwayChoice): String =
    joinNames(choice.connections) { rest, last -> stringResource(Res.string.location_phone_names_and, rest, last) }

/** That a change couldn't be saved, and how the choice still is. */
internal fun stillText(choice: HomeOrAwayChoice): StringResource =
    if (choice.connectionsMayKnow) Res.string.location_home_or_away_still_on else Res.string.location_home_or_away_still_off

@Composable
private fun onOrOff(choice: HomeOrAwayChoice): String =
    stringResource(if (choice.connectionsMayKnow) Res.string.accounts_settings_mobile_on else Res.string.accounts_settings_mobile_off)
