package com.nothomealone.shoppinglist.ui

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_history
import com.nothomealone.resources.ic_list
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_shopping_basket
import com.nothomealone.resources.ic_star
import com.nothomealone.resources.ic_star_off
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.shopping_list_favourites_title
import com.nothomealone.resources.shopping_list_favourites_unstar
import com.nothomealone.resources.shopping_list_history_bought
import com.nothomealone.resources.shopping_list_history_bought_last
import com.nothomealone.resources.shopping_list_history_screen_add_to_list
import com.nothomealone.resources.shopping_list_history_screen_bought_lately
import com.nothomealone.resources.shopping_list_history_screen_empty_text
import com.nothomealone.resources.shopping_list_history_screen_empty_title
import com.nothomealone.resources.shopping_list_history_screen_favourite_count
import com.nothomealone.resources.shopping_list_history_screen_find
import com.nothomealone.resources.shopping_list_history_screen_getting
import com.nothomealone.resources.shopping_list_history_screen_item_count
import com.nothomealone.resources.shopping_list_history_screen_load_failed
import com.nothomealone.resources.shopping_list_history_screen_make_favourite
import com.nothomealone.resources.shopping_list_history_screen_never_bought
import com.nothomealone.resources.shopping_list_history_screen_no_lists
import com.nothomealone.resources.shopping_list_history_screen_no_match
import com.nothomealone.resources.shopping_list_history_screen_nothing_yet
import com.nothomealone.resources.shopping_list_history_screen_remove_from_history
import com.nothomealone.resources.shopping_list_history_screen_which_list
import com.nothomealone.resources.shopping_list_history_title
import com.nothomealone.resources.shopping_list_item_panel_delete_offline
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shoppinglist.data.ShoppingList
import com.nothomealone.shoppinglist.data.Suggestion
import com.nothomealone.states.loadErrorReason
import com.nothomealone.text.isFoundBy
import com.nothomealone.ui.components.ChipGroup
import com.nothomealone.ui.components.ChoiceChip
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DockState
import com.nothomealone.ui.components.FOUND_SHOWN
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.LoadingRows
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.NoMatchText
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PickRow
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.RowsSection
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SectionedList
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.rememberFindText
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import kotlin.time.Clock
import kotlin.time.Instant

/** History and favourites, pushed from the lists: [ShoppingHistoryContent] wired to [viewModel]. */
@Composable
internal fun ShoppingHistoryScreen(
    navigator: ShellNavigator,
    viewModel: ShoppingHistoryViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    ShoppingNotices(notices = viewModel.notices, snackbar = snackbar)
    DisposableEffect(viewModel) { onDispose(viewModel::onLeave) }
    ShoppingHistoryContent(
        uiState = uiState,
        snackbar = snackbar,
        actions =
            ShoppingHistoryActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onAdd = viewModel::onAdd,
                onToggleFavourite = viewModel::onToggleFavourite,
                onRemove = viewModel::onRemove,
            ),
    )
}

/** What the screen's controls do: [ShoppingHistoryScreen] wires them; tests pass only those they follow. */
internal class ShoppingHistoryActions(
    val onBack: () -> Unit = {},
    val onRefresh: suspend () -> Unit = {},
    val onAdd: (Suggestion, ShoppingList) -> Unit = { _, _ -> },
    val onToggleFavourite: (Suggestion) -> Unit = {},
    val onRemove: (Suggestion) -> Unit = {},
)

/** Which name is open in the dock, and the list picked to add it to. */
@Stable
private class HistoryScreenState {
    var opened: String? by mutableStateOf(null)
        private set
    var listId: String? by mutableStateOf(null)

    /** The lists to pick from are open over the name's panel. */
    var picking by mutableStateOf(false)

    fun open(suggestion: Suggestion) {
        opened = suggestion.name
        listId = null
        picking = false
    }

    fun close() {
        opened = null
    }
}

/**
 * The favourites, then what was bought lately, as drawn from [uiState]. The dock's field finds a name, and a tap on
 * one opens what the member may do with it: add it to a list again, offline too, star it or remove it.
 */
@Composable
internal fun ShoppingHistoryContent(
    uiState: ShoppingHistoryUiState,
    actions: ShoppingHistoryActions,
    snackbar: SnackbarHostState,
    now: () -> Instant = Clock.System::now,
) {
    val state = remember { HistoryScreenState() }
    val shownAt = remember { now() }
    val find = rememberFindText()
    val boughtOf: @Composable (Suggestion) -> String = { timesBought(it, shownAt) }
    ScreenLayout(
        title = stringResource(Res.string.shopping_list_history_title),
        status =
            shoppingStatus(
                state = uiState.suggestions,
                offline = uiState.offline,
                fromOfflineCopy = uiState.fromOfflineCopy,
                outbox = uiState.outbox,
                loading = stringResource(Res.string.shopping_list_history_screen_getting),
                ready = { historyStatus(uiState) },
            ),
        onBack = actions.onBack,
        dock = { dock -> HistoryDock(dock, state, find, uiState, actions, snackbar, boughtOf) },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) { HistoryBody(uiState, state::open, boughtOf, padding) }
    }
}

@Composable
private fun historyStatus(uiState: ShoppingHistoryUiState): String {
    val items = uiState.all.size
    if (items == 0) return stringResource(Res.string.shopping_list_history_screen_nothing_yet)
    val favourites = uiState.favourites.size
    val starred = pluralStringResource(Res.plurals.shopping_list_history_screen_favourite_count, favourites, favourites)
    return "$starred · ${pluralStringResource(Res.plurals.shopping_list_history_screen_item_count, items, items)}"
}

@Composable
private fun HistoryBody(
    uiState: ShoppingHistoryUiState,
    onOpen: (Suggestion) -> Unit,
    boughtOf: @Composable (Suggestion) -> String,
    padding: PaddingValues,
) {
    when {
        uiState.suggestions == LoadState.Loading -> {
            LoadingRows()
        }

        uiState.suggestions is LoadState.Error -> {
            ScreenMessage(
                icon = Res.drawable.ic_history,
                title = stringResource(Res.string.shopping_list_history_screen_load_failed),
                text = stringResource(loadErrorReason(uiState.suggestions.cause)),
                padding = padding,
            )
        }

        uiState.all.isEmpty() -> {
            ScreenMessage(
                icon = Res.drawable.ic_history,
                title = stringResource(Res.string.shopping_list_history_screen_empty_title),
                text = stringResource(Res.string.shopping_list_history_screen_empty_text),
                padding = padding,
            )
        }

        else -> {
            SectionedList(
                sections =
                    listOf(
                        RowsSection("favourites", stringResource(Res.string.shopping_list_favourites_title), uiState.favourites),
                        RowsSection(
                            "bought",
                            stringResource(Res.string.shopping_list_history_screen_bought_lately),
                            uiState.boughtLately,
                        ),
                    ),
                keyOf = { it.name },
                padding = padding,
            ) { HistoryRow(it, boughtOf(it), onOpen) }
        }
    }
}

@Composable
private fun HistoryRow(
    suggestion: Suggestion,
    bought: String,
    onOpen: (Suggestion) -> Unit,
) {
    ScreenRow(
        title = suggestion.name,
        supporting = bought,
        lead = { LeadTile(if (suggestion.favourite) Res.drawable.ic_star else Res.drawable.ic_shopping_basket) },
        onClick = { onOpen(suggestion) },
    )
}

/** "Bought 3 times, last on 12 December". */
@Composable
private fun timesBought(
    suggestion: Suggestion,
    now: Instant,
): String {
    val count = suggestion.timesBought
    val last = suggestion.lastBoughtAt
    return when {
        count == 0 -> stringResource(Res.string.shopping_list_history_screen_never_bought)
        last == null -> pluralStringResource(Res.plurals.shopping_list_history_bought, count, count)
        else -> pluralStringResource(Res.plurals.shopping_list_history_bought_last, count, count, shoppingDay(last, now))
    }
}

@Composable
private fun HistoryDock(
    dock: DockState,
    state: HistoryScreenState,
    find: FindText,
    uiState: ShoppingHistoryUiState,
    actions: ShoppingHistoryActions,
    snackbar: SnackbarHostState,
    boughtOf: @Composable (Suggestion) -> String,
) {
    // As it is now: another member may have removed it.
    val opened = uiState.all.firstOrNull { it.name == state.opened }
    Dock(
        state = dock,
        snackbar = snackbar,
        panel =
            when {
                opened != null -> openedPanel(opened, boughtOf(opened), state, uiState, actions)
                find.open && uiState.suggestions is LoadState.Content -> foundPanel(find, uiState, state::open, boughtOf)
                else -> null
            },
    ) {
        if (uiState.suggestions is LoadState.Error) {
            TryAgainRow(actions.onRefresh)
        } else {
            DockFieldRow(
                state = find.input,
                onFocus = find::reopen,
                placeholder = stringResource(Res.string.shopping_list_history_screen_find),
            )
        }
    }
}

@Composable
private fun openedPanel(
    suggestion: Suggestion,
    bought: String,
    state: HistoryScreenState,
    uiState: ShoppingHistoryUiState,
    actions: ShoppingHistoryActions,
): DockPanel {
    val lists = uiState.addingTo.orEmpty()
    val picked = lists.firstOrNull { it.id == state.listId } ?: lists.firstOrNull()
    return if (state.picking && picked != null) {
        pickListPanel(lists, picked, onPick = { state.listId = it.id }, onClose = { state.picking = false })
    } else {
        suggestionPanel(suggestion, bought, lists, picked, state, uiState, actions)
    }
}

/** What the member may do with [suggestion]; one who may only look sees its category and how often it was bought. */
@Composable
private fun suggestionPanel(
    suggestion: Suggestion,
    bought: String,
    lists: List<ShoppingList>,
    picked: ShoppingList?,
    state: HistoryScreenState,
    uiState: ShoppingHistoryUiState,
    actions: ShoppingHistoryActions,
): DockPanel {
    val permissions = uiState.permissions
    val online = !uiState.needsConnection
    val noLists = permissions.canEdit && uiState.addingTo?.isEmpty() == true
    return DockPanel(
        key = "history-item",
        title = suggestion.name,
        onClose = state::close,
        row =
            picked?.let { list ->
                {
                    DockButtonRow(
                        text = stringResource(Res.string.shopping_list_history_screen_add_to_list),
                        icon = Res.drawable.ic_plus,
                        onClick = closeThen { actions.onAdd(suggestion, list) },
                    )
                }
            },
    ) {
        PanelTitle(suggestion.name, supporting = "${stringResource(categoryName(suggestion.category))} · $bought")
        if (picked != null) WhichList(lists, picked, onPick = { state.listId = it.id }, onPickFromAll = { state.picking = true })
        if (noLists) PanelText(stringResource(Res.string.shopping_list_history_screen_no_lists))
        if (online && permissions.mayChangeFavourites) {
            OptionRow(
                text =
                    stringResource(
                        if (suggestion.favourite) {
                            Res.string.shopping_list_favourites_unstar
                        } else {
                            Res.string.shopping_list_history_screen_make_favourite
                        },
                    ),
                icon = if (suggestion.favourite) Res.drawable.ic_star_off else Res.drawable.ic_star,
                onClick = closeThen { actions.onToggleFavourite(suggestion) },
            )
        }
        if (online && permissions.mayRemoveHistory && suggestion.historyId != null) {
            OptionRow(
                text = stringResource(Res.string.shopping_list_history_screen_remove_from_history),
                icon = Res.drawable.ic_trash_2,
                onClick = closeThen { actions.onRemove(suggestion) },
                destructive = true,
            )
        }
        if (!online && permissions.canEdit) {
            PanelText(
                text = stringResource(Res.string.shopping_list_item_panel_delete_offline),
                modifier = Modifier.padding(top = NhaSpacing.space3),
            )
        }
    }
}

/** The list a name is added to: a few are chips, and more open as rows to pick from. */
@Composable
private fun WhichList(
    lists: List<ShoppingList>,
    picked: ShoppingList,
    onPick: (ShoppingList) -> Unit,
    onPickFromAll: () -> Unit,
) {
    val label = stringResource(Res.string.shopping_list_history_screen_which_list)
    if (lists.size > LISTS_AS_CHIPS) {
        OptionRow(text = label, icon = Res.drawable.ic_list, value = picked.name, onClick = onPickFromAll)
        return
    }
    PanelLabel(label)
    ChipGroup {
        lists.forEach { list ->
            ChoiceChip(text = list.name, selected = list.id == picked.id, onSelectedChange = { onPick(list) }, onlyOne = true)
        }
    }
}

@Composable
private fun pickListPanel(
    lists: List<ShoppingList>,
    picked: ShoppingList,
    onPick: (ShoppingList) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.shopping_list_history_screen_which_list)
    return DockPanel(key = "history-lists", title = title, onClose = onClose) {
        PanelTitle(title)
        lists.forEach { list ->
            PickRow(
                text = list.name,
                picked = list.id == picked.id,
                onPick = {
                    onPick(list)
                    onClose()
                },
            )
        }
    }
}

/** Over the field while the member types: the names holding what they typed. */
@Composable
private fun foundPanel(
    find: FindText,
    uiState: ShoppingHistoryUiState,
    onOpen: (Suggestion) -> Unit,
    boughtOf: @Composable (Suggestion) -> String,
): DockPanel {
    val found = (uiState.favourites + uiState.boughtLately).filter { it.name.isFoundBy(find.text) }.take(FOUND_SHOWN)
    return DockPanel(
        key = "history-found",
        title = stringResource(Res.string.shopping_list_history_screen_find),
        onClose = find::close,
        keepsTyping = true,
    ) {
        val dock = LocalDockState.current
        found.forEach { suggestion ->
            HistoryRow(
                suggestion = suggestion,
                bought = boughtOf(suggestion),
                onOpen = {
                    find.clear()
                    dock.closeThen { onOpen(it) }
                },
            )
        }
        if (found.isEmpty()) NoMatchText(stringResource(Res.string.shopping_list_history_screen_no_match))
    }
}

/** With more lists than this, they are rows of their own panel rather than chips. */
private const val LISTS_AS_CHIPS = 5
