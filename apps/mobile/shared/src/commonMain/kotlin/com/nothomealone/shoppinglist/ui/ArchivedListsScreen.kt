package com.nothomealone.shoppinglist.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_archive
import com.nothomealone.resources.shopping_list_lists_archived
import com.nothomealone.resources.shopping_list_lists_load_failed
import com.nothomealone.resources.shopping_list_lists_no_archived
import com.nothomealone.resources.shopping_list_lists_no_archived_description
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shoppinglist.ShoppingListRoute
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/** The archived lists, pushed from the lists screen: [ArchivedListsContent] wired to [viewModel]. */
@Composable
internal fun ArchivedListsScreen(
    navigator: ShellNavigator,
    viewModel: ShoppingListsViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    ShoppingNotices(notices = viewModel.notices, snackbar = snackbar)
    ArchivedListsContent(
        uiState = uiState,
        snackbar = snackbar,
        onBack = navigator::back,
        onRefresh = viewModel::refresh,
        onOpenList = { navigator.push(ShoppingListRoute(it)) },
        actions = viewModel.listActions(),
    )
}

/**
 * The archived lists as drawn from [uiState], as the web's Archived section: each card opens its list,
 * read-only, and its long-press offers Restore and Delete the list, as the member may.
 */
@Composable
internal fun ArchivedListsContent(
    uiState: ShoppingListsUiState,
    snackbar: SnackbarHostState,
    onBack: () -> Unit,
    onRefresh: suspend () -> Unit,
    onOpenList: (String) -> Unit,
    actions: ListActions,
    modifier: Modifier = Modifier,
) {
    val listActions = rememberListActionsState()
    Box(modifier = modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) {
            TopBar(
                title = stringResource(Res.string.shopping_list_lists_archived),
                navigation = { TopBarBackButton(onClick = onBack) },
                modifier = Modifier.fillMaxWidth(),
            )
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                ScreenState(
                    state = uiState.lists,
                    errorTitle = stringResource(Res.string.shopping_list_lists_load_failed),
                    onRetry = onRefresh,
                    skeleton = { ListsSkeleton() },
                    isEmpty = { archivedLists(it.lists).isEmpty() },
                    empty = { NoArchivedLists() },
                ) { data ->
                    RefreshableLists(onRefresh = onRefresh) {
                        LazyColumn(
                            modifier = Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.navigationBars),
                            contentPadding = PaddingValues(NhaSpacing.space4),
                            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
                        ) {
                            items(archivedLists(data.lists), key = { it.id }) { list ->
                                ListCard(
                                    list = list,
                                    onOpen = { onOpenList(list.id) },
                                    onLongPress = if (hasListActions(list, uiState.permissions)) ({ listActions.open(list) }) else null,
                                )
                            }
                        }
                    }
                }
                SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
            }
        }
        ListActionsLayer(
            state = listActions,
            permissions = uiState.permissions,
            needsConnection = uiState.needsConnection,
            actions = actions,
        )
    }
}

@Composable
private fun NoArchivedLists() {
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        EmptyState(
            icon = Res.drawable.ic_archive,
            title = stringResource(Res.string.shopping_list_lists_no_archived),
            text = stringResource(Res.string.shopping_list_lists_no_archived_description),
            modifier = Modifier.fillMaxWidth(),
        )
    }
}
