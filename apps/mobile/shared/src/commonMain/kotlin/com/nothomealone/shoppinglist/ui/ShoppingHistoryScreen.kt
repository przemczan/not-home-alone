package com.nothomealone.shoppinglist.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_star
import com.nothomealone.resources.ic_star_off
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.mobile_newer_app_date
import com.nothomealone.resources.shopping_list_favourites_empty
import com.nothomealone.resources.shopping_list_favourites_star_named
import com.nothomealone.resources.shopping_list_favourites_title
import com.nothomealone.resources.shopping_list_favourites_unstar_named
import com.nothomealone.resources.shopping_list_history_bought
import com.nothomealone.resources.shopping_list_history_bought_last
import com.nothomealone.resources.shopping_list_history_description
import com.nothomealone.resources.shopping_list_history_empty
import com.nothomealone.resources.shopping_list_history_heading
import com.nothomealone.resources.shopping_list_history_load_failed
import com.nothomealone.resources.shopping_list_history_loading
import com.nothomealone.resources.shopping_list_history_remove_body
import com.nothomealone.resources.shopping_list_history_remove_body_favourite
import com.nothomealone.resources.shopping_list_history_remove_cancel
import com.nothomealone.resources.shopping_list_history_remove_confirm
import com.nothomealone.resources.shopping_list_history_remove_named
import com.nothomealone.resources.shopping_list_history_remove_title
import com.nothomealone.resources.shopping_list_history_title
import com.nothomealone.resources.shopping_list_offline_needs_connection
import com.nothomealone.settings.RowDivider
import com.nothomealone.settings.SettingsSectionHeader
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shoppinglist.data.Suggestion
import com.nothomealone.shoppinglist.data.favourites
import com.nothomealone.shoppinglist.data.history
import com.nothomealone.states.ScreenState
import com.nothomealone.today.monthName
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import kotlin.time.Instant

/** History and favourites (design 6.4), pushed from the lists: [ShoppingHistoryContent] wired to [viewModel]. */
@Composable
internal fun ShoppingHistoryScreen(
    navigator: ShellNavigator,
    viewModel: ShoppingHistoryViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    ShoppingNotices(notices = viewModel.notices, snackbar = snackbar)
    ShoppingHistoryContent(
        uiState = uiState,
        snackbar = snackbar,
        actions =
            ShoppingHistoryActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onToggleFavourite = viewModel::onToggleFavourite,
                onRemove = viewModel::onRemove,
                onRemoveConfirmed = viewModel::onRemoveConfirmed,
                onRemoveDismissed = viewModel::onRemoveDismissed,
            ),
    )
}

/** What the screen's controls do: [ShoppingHistoryScreen] wires them; tests pass only those they follow. */
internal class ShoppingHistoryActions(
    val onBack: () -> Unit = {},
    val onRefresh: suspend () -> Unit = {},
    val onToggleFavourite: (Suggestion) -> Unit = {},
    val onRemove: (Suggestion) -> Unit = {},
    val onRemoveConfirmed: () -> Unit = {},
    val onRemoveDismissed: () -> Unit = {},
)

/**
 * The favourites, then the history, as drawn from [uiState]: each history entry says how often it was
 * bought and when last. A member who may edit has the star on each row and the bin on history rows;
 * offline they are off and the screen says "Needs a connection".
 */
@Composable
internal fun ShoppingHistoryContent(
    uiState: ShoppingHistoryUiState,
    actions: ShoppingHistoryActions,
    snackbar: SnackbarHostState,
    modifier: Modifier = Modifier,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
) {
    Box(modifier = modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) {
            TopBar(
                title = stringResource(Res.string.shopping_list_history_title),
                navigation = { TopBarBackButton(onClick = actions.onBack) },
                modifier = Modifier.fillMaxWidth(),
            )
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                ScreenState(
                    state = uiState.suggestions,
                    errorTitle = stringResource(Res.string.shopping_list_history_load_failed),
                    onRetry = actions.onRefresh,
                    skeleton = { HistorySkeleton() },
                ) { suggestions ->
                    HistorySections(suggestions = suggestions, uiState = uiState, actions = actions, timeZone = timeZone)
                }
                SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
            }
        }
        RemoveEntryDialog(removing = uiState.removing, actions = actions)
    }
}

@Composable
private fun HistorySections(
    suggestions: List<Suggestion>,
    uiState: ShoppingHistoryUiState,
    actions: ShoppingHistoryActions,
    timeZone: TimeZone,
) {
    val mayChangeFavourites = uiState.permissions.mayChangeFavourites
    val mayRemoveHistory = uiState.permissions.mayRemoveHistory
    Column(
        modifier =
            Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .windowInsetsPadding(WindowInsets.navigationBars)
                .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space4, bottom = NhaSpacing.space4),
    ) {
        ScreenIntro(
            text = stringResource(Res.string.shopping_list_history_description),
            needsConnection = uiState.offline && (mayChangeFavourites || mayRemoveHistory),
        )
        SettingsSectionHeader(stringResource(Res.string.shopping_list_favourites_title))
        RowsCard(rows = favourites(suggestions), empty = stringResource(Res.string.shopping_list_favourites_empty)) { suggestion ->
            ListRow(
                title = suggestion.name,
                trailing =
                    if (mayChangeFavourites) {
                        (
                            {
                                FavouriteButton(
                                    suggestion,
                                    uiState.canChange,
                                    actions.onToggleFavourite,
                                )
                            }
                        )
                    } else {
                        null
                    },
            )
        }
        SettingsSectionHeader(stringResource(Res.string.shopping_list_history_heading))
        RowsCard(rows = history(suggestions), empty = stringResource(Res.string.shopping_list_history_empty)) { suggestion ->
            ListRow(
                title = suggestion.name,
                supportingText = timesBought(suggestion, timeZone),
                trailing =
                    if (mayChangeFavourites || mayRemoveHistory) {
                        {
                            Row {
                                if (mayChangeFavourites) FavouriteButton(suggestion, uiState.canChange, actions.onToggleFavourite)
                                if (mayRemoveHistory) {
                                    IconButton(
                                        icon = Res.drawable.ic_trash_2,
                                        contentDescription = stringResource(Res.string.shopping_list_history_remove_named, suggestion.name),
                                        onClick = { actions.onRemove(suggestion) },
                                        enabled = uiState.canChange,
                                    )
                                }
                            }
                        }
                    } else {
                        null
                    },
            )
        }
    }
}

/** What a screen is for, and "Needs a connection" under it while its changes are off offline. */
@Composable
internal fun ScreenIntro(
    text: String,
    needsConnection: Boolean,
) {
    Column(modifier = Modifier.padding(horizontal = NhaSpacing.space1), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
        Text(text = text, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground)
        if (needsConnection) {
            Text(
                text = stringResource(Res.string.shopping_list_offline_needs_connection),
                style = NhaTheme.typography.caption,
                color = NhaTheme.colors.subtleForeground,
            )
        }
    }
}

/** A card of [rows], a hairline between each two, or the [empty] line when there are none. */
@Composable
private fun RowsCard(
    rows: List<Suggestion>,
    empty: String,
    row: @Composable (Suggestion) -> Unit,
) {
    Card(modifier = Modifier.fillMaxWidth()) {
        if (rows.isEmpty()) {
            Text(
                text = empty,
                style = NhaTheme.typography.bodySm,
                color = NhaTheme.colors.mutedForeground,
                modifier = Modifier.padding(NhaSpacing.space4),
            )
        }
        rows.forEachIndexed { index, suggestion ->
            if (index > 0) RowDivider()
            row(suggestion)
        }
    }
}

@Composable
private fun FavouriteButton(
    suggestion: Suggestion,
    enabled: Boolean,
    onToggle: (Suggestion) -> Unit,
) {
    val label =
        if (suggestion.favourite) Res.string.shopping_list_favourites_unstar_named else Res.string.shopping_list_favourites_star_named
    IconButton(
        icon = if (suggestion.favourite) Res.drawable.ic_star_off else Res.drawable.ic_star,
        contentDescription = stringResource(label, suggestion.name),
        onClick = { onToggle(suggestion) },
        enabled = enabled,
    )
}

/** "Bought 3 times, last on 12 December 2026", as the web's history row says it. */
@Composable
private fun timesBought(
    suggestion: Suggestion,
    timeZone: TimeZone,
): String {
    val count = suggestion.timesBought
    val last = suggestion.lastBoughtAt ?: return pluralStringResource(Res.plurals.shopping_list_history_bought, count, count)
    return pluralStringResource(Res.plurals.shopping_list_history_bought_last, count, count, boughtDay(last, timeZone))
}

@Composable
private fun boughtDay(
    instant: Instant,
    timeZone: TimeZone,
): String {
    val date = instant.toLocalDateTime(timeZone).date
    return stringResource(
        Res.string.mobile_newer_app_date,
        date.day.toString(),
        stringResource(monthName(date.month)),
        date.year.toString(),
    )
}

/** "Remove <name> from the history?": a favourite of the same name stays. */
@Composable
private fun RemoveEntryDialog(
    removing: Suggestion?,
    actions: ShoppingHistoryActions,
) {
    Dialog(
        visible = removing != null,
        title = stringResource(Res.string.shopping_list_history_remove_title, removing?.name.orEmpty()),
        text =
            stringResource(
                if (removing?.favourite == true) {
                    Res.string.shopping_list_history_remove_body_favourite
                } else {
                    Res.string.shopping_list_history_remove_body
                },
            ),
        confirm = DialogAction(stringResource(Res.string.shopping_list_history_remove_confirm), actions.onRemoveConfirmed),
        dismiss = DialogAction(stringResource(Res.string.shopping_list_history_remove_cancel), actions.onRemoveDismissed),
        destructive = true,
    )
}

/** Two cards of rows, while the history first loads (design 11.1). */
@Composable
private fun HistorySkeleton() {
    SkeletonGroup(contentDescription = stringResource(Res.string.shopping_list_history_loading)) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space5),
        ) {
            repeat(SKELETON_ROWS) {
                Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5)) {
                    Skeleton(modifier = Modifier.fillMaxWidth(TITLE_WIDTH).height(NhaSpacing.space4))
                    Skeleton(modifier = Modifier.fillMaxWidth(DETAIL_WIDTH).height(NhaSpacing.space3))
                }
            }
        }
    }
}

private const val SKELETON_ROWS = 5
private const val TITLE_WIDTH = 0.4f
private const val DETAIL_WIDTH = 0.6f
