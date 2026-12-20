package com.nothomealone.location.places

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.StoredLink
import com.nothomealone.location.LocationEditPlaceRoute
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.map.FamilyMap
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.map.MapFocus
import com.nothomealone.location.map.MapMarker
import com.nothomealone.location.map.MapPlace
import com.nothomealone.location.sharing.MemberAvatar
import com.nothomealone.location.sharing.namesOf
import com.nothomealone.location.ui.FamilyMapArea
import com.nothomealone.location.ui.rememberMapLook
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_map_pin_off
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.location_places_alerts_arrives
import com.nothomealone.resources.location_places_alerts_arrives_label
import com.nothomealone.resources.location_places_alerts_description
import com.nothomealone.resources.location_places_alerts_leaves
import com.nothomealone.resources.location_places_alerts_leaves_label
import com.nothomealone.resources.location_places_alerts_nobody
import com.nothomealone.resources.location_places_alerts_not_sharing
import com.nothomealone.resources.location_places_alerts_person
import com.nothomealone.resources.location_places_alerts_save_failed
import com.nothomealone.resources.location_places_alerts_title
import com.nothomealone.resources.location_places_delete_action
import com.nothomealone.resources.location_places_delete_body
import com.nothomealone.resources.location_places_delete_cancel
import com.nothomealone.resources.location_places_delete_confirm
import com.nothomealone.resources.location_places_delete_failed
import com.nothomealone.resources.location_places_delete_forbidden
import com.nothomealone.resources.location_places_delete_title
import com.nothomealone.resources.location_places_load_failed
import com.nothomealone.resources.location_places_place_added_by
import com.nothomealone.resources.location_places_place_added_by_removed
import com.nothomealone.resources.location_places_place_edit
import com.nothomealone.resources.location_places_place_gone_body
import com.nothomealone.resources.location_places_place_gone_title
import com.nothomealone.resources.location_places_place_here_now
import com.nothomealone.resources.location_places_title
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.ItemActionMenuItems
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.shell.itemactions.ItemActions
import com.nothomealone.shell.itemactions.rememberItemActions
import com.nothomealone.shell.memberColor
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.MenuItem
import com.nothomealone.ui.components.OverflowMenu
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.Switch
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.initials
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * Design 4.3, a place and the member's alerts for it, pushed from the Places tab or a link: [PlaceContent] wired to
 * [viewModel], with the actions other modules offer on the place, such as Send to chat. Once the place is deleted the
 * screen goes back; a refused change says why.
 */
@Composable
fun PlaceScreen(
    placeId: String,
    navigator: ShellNavigator,
    viewModel: PlaceViewModel = koinViewModel(key = "location-place-$placeId") { parametersOf(placeId) },
    renderers: FamilyMapRenderers = koinInject(),
    itemActionRouter: ItemActionRouter = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val look = rememberMapLook()
    val map by remember(look) { viewModel.map(look) }.collectAsStateWithLifecycle(LoadState.Loading)
    val snackbar = rememberSnackbarHostState()
    val itemActions =
        (uiState.place as? LoadState.Content)?.data?.let { details ->
            rememberPlaceItemActions(details.place.id, details.place.name, navigator, snackbar, itemActionRouter)
        }
    LaunchedEffect(viewModel) {
        viewModel.notices.collect { notice ->
            when (notice) {
                PlaceNotice.Deleted -> {
                    navigator.back()
                }

                is PlaceNotice.DeleteFailed -> {
                    val text =
                        if (notice.forbidden) Res.string.location_places_delete_forbidden else Res.string.location_places_delete_failed
                    launch { snackbar.show(getString(text)) }
                }

                PlaceNotice.AlertsFailed -> {
                    launch { snackbar.show(getString(Res.string.location_places_alerts_save_failed)) }
                }
            }
        }
    }
    PlaceContent(
        uiState = uiState,
        map = map,
        renderers = renderers,
        snackbar = snackbar,
        itemActions = itemActions,
        actions =
            PlaceActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onRetryMap = { viewModel.refreshMap(look) },
                onEdit = { navigator.push(LocationEditPlaceRoute(placeId)) },
                onArrive = viewModel::onArrive,
                onLeave = viewModel::onLeave,
                onDelete = viewModel::onDelete,
                onDeleteConfirmed = viewModel::onDeleteConfirmed,
                onDeleteDismissed = viewModel::onDeleteDismissed,
            ),
    )
}

/** The actions other modules offer on the place [placeId], named [name]: a place is the family's, never private. */
@Composable
internal fun rememberPlaceItemActions(
    placeId: String,
    name: String,
    navigator: ShellNavigator,
    snackbar: SnackbarHostState,
    router: ItemActionRouter = koinInject(),
): ItemActions =
    rememberItemActions(
        item = ActionItem(StoredLink(ModuleKeys.LOCATION, placeId), name),
        private = false,
        navigator = navigator,
        snackbar = snackbar,
        router = router,
    )

/** What the place's controls do: [PlaceScreen] wires them; tests pass only those they follow. */
internal class PlaceActions(
    val onBack: () -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    /** "Try again" on the map. */
    val onRetryMap: suspend () -> Unit = {},
    val onEdit: () -> Unit = {},
    val onArrive: (memberId: String, on: Boolean) -> Unit = { _, _ -> },
    val onLeave: (memberId: String, on: Boolean) -> Unit = { _, _ -> },
    val onDelete: () -> Unit = {},
    val onDeleteConfirmed: () -> Unit = {},
    val onDeleteDismissed: () -> Unit = {},
)

/**
 * The place on a phone (design 4.3): its name in the top bar with the pencil and the menu, which holds the
 * [itemActions] other modules offer on it, such as Send to chat, and "Delete place" for whoever may delete it; a
 * small map centred on its circle; "150 m · Added by Tomek · Ola is here now"; and the member's own alerts, a row per
 * person. Over it, the delete confirm (4.4) and the open item action's sheet.
 */
@Composable
internal fun PlaceContent(
    uiState: PlaceUiState,
    map: LoadState<FamilyMapSpec>,
    renderers: FamilyMapRenderers,
    actions: PlaceActions,
    modifier: Modifier = Modifier,
    snackbar: SnackbarHostState = rememberSnackbarHostState(),
    itemActions: ItemActions? = null,
) {
    val details = (uiState.place as? LoadState.Content)?.data
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title = details?.place?.name ?: stringResource(Res.string.location_places_title),
            navigation = { TopBarBackButton(onClick = actions.onBack) },
            actions = { if (details != null) PlaceTopBarActions(details, uiState.deleting, actions, itemActions) },
            modifier = Modifier.fillMaxWidth(),
        )
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            ScreenState(
                state = uiState.place,
                errorTitle = stringResource(Res.string.location_places_load_failed),
                onRetry = actions.onRefresh,
                skeleton = { PlaceSkeleton() },
                isEmpty = { it == null },
                empty = { PlaceGone() },
                modifier = Modifier.fillMaxSize(),
            ) { shown ->
                if (shown != null) {
                    RefreshableLists(onRefresh = actions.onRefresh) {
                        PlaceBody(shown, uiState, map, renderers, actions)
                    }
                }
            }
            SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
    }
    details?.let { DeletePlaceDialog(it.place.name, uiState.askingToDelete, actions) }
    itemActions?.OpenSheet()
}

/**
 * The pencil, for a member with edit, and the menu with the actions other modules offer, then "Delete place", for
 * whoever may delete the place; no menu when it would be empty.
 */
@Composable
private fun PlaceTopBarActions(
    details: PlaceDetails,
    deleting: Boolean,
    actions: PlaceActions,
    itemActions: ItemActions?,
) {
    if (details.mayEdit) {
        IconButton(
            icon = Res.drawable.ic_pencil,
            contentDescription = stringResource(Res.string.location_places_place_edit),
            onClick = actions.onEdit,
            modifier = Modifier.testTag("location-place-edit"),
        )
    }
    val offered = itemActions?.takeIf { it.menuItems.isNotEmpty() }
    if (details.mayDelete || offered != null) {
        var open by remember { mutableStateOf(false) }
        OverflowMenu(expanded = open, onExpandedChange = { open = it }, modifier = Modifier.testTag("location-place-more")) {
            if (offered != null) ItemActionMenuItems(offered, onPick = { open = false })
            if (details.mayDelete) {
                MenuItem(
                    text = stringResource(Res.string.location_places_delete_action),
                    onClick = {
                        open = false
                        actions.onDelete()
                    },
                    icon = Res.drawable.ic_trash_2,
                    destructive = true,
                    enabled = !deleting,
                    modifier = Modifier.testTag("location-place-delete"),
                )
            }
        }
    }
}

/** The map, the place's line and the member's alerts, one list that scrolls. */
@Composable
private fun PlaceBody(
    details: PlaceDetails,
    uiState: PlaceUiState,
    map: LoadState<FamilyMapSpec>,
    renderers: FamilyMapRenderers,
    actions: PlaceActions,
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize().testTag("location-place"),
        contentPadding = PaddingValues(bottom = NhaSpacing.space4 + WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()),
    ) {
        item(key = "map") {
            FamilyMapArea(
                map = map,
                canSetUpMap = uiState.canSetUpMap,
                onRetry = actions.onRetryMap,
                renderers = renderers,
                modifier = Modifier.fillMaxWidth().height(SMALL_MAP_HEIGHT),
            ) { spec -> PlaceMap(spec, details, renderers) }
        }
        item(key = "line") { PlaceLine(details) }
        item(key = "alerts-title") { AlertsTitle() }
        val alerts = uiState.alerts
        when (alerts) {
            is LoadState.Content -> {
                if (alerts.data.isEmpty()) {
                    item(key = "nobody") { MutedLine(stringResource(Res.string.location_places_alerts_nobody)) }
                } else {
                    item(key = "alerts-head") { AlertsHead() }
                    items(alerts.data, key = { it.member.id }) { row -> AlertRowView(row, details.place.name, actions) }
                }
            }

            is LoadState.Error -> {
                item(key = "alerts-failed") { MutedLine(stringResource(Res.string.location_places_load_failed)) }
            }

            LoadState.Loading -> {
                item(key = "alerts-loading") { AlertsSkeleton() }
            }
        }
    }
}

/** The family's map around the place: its circle whole, and whoever is there now. */
@Composable
private fun PlaceMap(
    spec: FamilyMapSpec,
    details: PlaceDetails,
    renderers: FamilyMapRenderers,
) {
    val place = details.place
    val circleColour = NhaTheme.colors.info
    FamilyMap(
        spec = spec,
        markers = details.hereNow.mapNotNull { it.toMarker() },
        places = listOf(MapPlace(place.id, place.centre, place.radiusMeters.toDouble(), circleColour)),
        focus = MapFocus.Area(place.centre, place.radiusMeters.toDouble(), key = place.id),
        renderers = renderers,
        modifier = Modifier.fillMaxSize().testTag("location-place-map"),
    )
}

@Composable
private fun MemberOnMap.toMarker(): MapMarker? {
    val latest = latest ?: return null
    return MapMarker(
        id = member.id,
        position = latest.position,
        accuracyMeters = latest.accuracyMeters,
        initials = initials(member.displayName),
        colour = memberColor(member.colour).color,
    )
}

/** "150 m · Added by Tomek · Ola is here now". */
@Composable
private fun PlaceLine(details: PlaceDetails) {
    val addedBy =
        details.addedBy?.let { stringResource(Res.string.location_places_place_added_by, it.displayName) }
            ?: stringResource(Res.string.location_places_place_added_by_removed)
    val here = details.hereNow.map { it.member }
    val hereNow =
        here.takeIf { it.isNotEmpty() }?.let { pluralStringResource(Res.plurals.location_places_place_here_now, it.size, namesOf(it)) }
    MutedLine(
        text = listOfNotNull(radiusText(details.place.radiusMeters), addedBy, hereNow).joinToString(LINE_SEPARATOR),
        modifier = Modifier.padding(top = NhaSpacing.space3).testTag("location-place-line"),
    )
}

/** "Your alerts", and that only the member gets them. */
@Composable
private fun AlertsTitle() {
    Column(
        modifier = Modifier.fillMaxWidth().padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space4),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5),
    ) {
        Text(
            text = stringResource(Res.string.location_places_alerts_title),
            style = NhaTheme.typography.sectionTitle,
            color = NhaTheme.colors.foreground,
            modifier = Modifier.semantics { heading() },
        )
        Text(
            text = stringResource(Res.string.location_places_alerts_description),
            style = NhaTheme.typography.bodySm,
            color = NhaTheme.colors.mutedForeground,
        )
    }
}

/** The table's head: Person, Arrives, Leaves. */
@Composable
private fun AlertsHead() {
    Row(
        modifier = Modifier.fillMaxWidth().padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space3),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        HeadText(stringResource(Res.string.location_places_alerts_person), TextAlign.Start, Modifier.weight(1f))
        HeadText(stringResource(Res.string.location_places_alerts_arrives), TextAlign.Center, Modifier.width(SWITCH_COLUMN))
        HeadText(stringResource(Res.string.location_places_alerts_leaves), TextAlign.Center, Modifier.width(SWITCH_COLUMN))
    }
}

@Composable
private fun HeadText(
    text: String,
    align: TextAlign,
    modifier: Modifier,
) {
    Text(
        text = text.uppercase(),
        style = NhaTheme.typography.overline,
        color = NhaTheme.colors.subtleForeground,
        textAlign = align,
        modifier = modifier,
    )
}

/**
 * One person's row: their avatar and name, greyed with "Not sharing with you now" while they don't share with the
 * member, and the Arrives and Leaves switches, which still work then, as the alert is kept for when they share.
 */
@Composable
private fun AlertRowView(
    row: AlertRow,
    placeName: String,
    actions: PlaceActions,
) {
    val member = row.member
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space14)
                .padding(horizontal = NhaSpacing.space4)
                .testTag("location-alert-${member.id}"),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(
            modifier = Modifier.weight(1f).alpha(if (row.sharesWithYou) 1f else NOT_SHARING_ALPHA),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            MemberAvatar(member, AvatarSize.Sm)
            Column {
                Text(text = member.displayName, style = NhaTheme.typography.body, color = NhaTheme.colors.foreground)
                if (!row.sharesWithYou) {
                    Text(
                        text = stringResource(Res.string.location_places_alerts_not_sharing),
                        style = NhaTheme.typography.bodySm,
                        color = NhaTheme.colors.mutedForeground,
                    )
                }
            }
        }
        Box(modifier = Modifier.width(SWITCH_COLUMN), contentAlignment = Alignment.Center) {
            Switch(
                checked = row.onArrive,
                onCheckedChange = { on -> actions.onArrive(member.id, on) },
                label = stringResource(Res.string.location_places_alerts_arrives_label, member.displayName, placeName),
                showLabel = false,
                modifier = Modifier.testTag("location-alert-${member.id}-arrive"),
            )
        }
        Box(modifier = Modifier.width(SWITCH_COLUMN), contentAlignment = Alignment.Center) {
            Switch(
                checked = row.onLeave,
                onCheckedChange = { on -> actions.onLeave(member.id, on) },
                label = stringResource(Res.string.location_places_alerts_leaves_label, member.displayName, placeName),
                showLabel = false,
                modifier = Modifier.testTag("location-alert-${member.id}-leave"),
            )
        }
    }
}

/** A line of muted text, padded as the screen's. */
@Composable
private fun MutedLine(
    text: String,
    modifier: Modifier = Modifier,
) {
    Text(
        text = text,
        style = NhaTheme.typography.bodySm,
        color = NhaTheme.colors.mutedForeground,
        modifier = modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
    )
}

/** "Delete School?": everyone's alerts for it go with it (design 4.4). */
@Composable
private fun DeletePlaceDialog(
    name: String,
    visible: Boolean,
    actions: PlaceActions,
) {
    Dialog(
        visible = visible,
        title = stringResource(Res.string.location_places_delete_title, name),
        text = stringResource(Res.string.location_places_delete_body, name),
        confirm = DialogAction(stringResource(Res.string.location_places_delete_confirm), actions.onDeleteConfirmed),
        dismiss = DialogAction(stringResource(Res.string.location_places_delete_cancel), actions.onDeleteDismissed),
        destructive = true,
    )
}

/** The place was deleted, or the link is wrong. */
@Composable
private fun PlaceGone() {
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(top = NhaSpacing.space8)) {
        EmptyState(
            icon = Res.drawable.ic_map_pin_off,
            title = stringResource(Res.string.location_places_place_gone_title),
            text = stringResource(Res.string.location_places_place_gone_body),
            modifier = Modifier.fillMaxWidth().testTag("location-place-gone"),
        )
    }
}

/** The map's area and two lines, while the place first loads. */
@Composable
private fun PlaceSkeleton() {
    SkeletonGroup {
        Column(modifier = Modifier.fillMaxWidth()) {
            Box(modifier = Modifier.fillMaxWidth().height(SMALL_MAP_HEIGHT).background(NhaTheme.colors.muted))
            AlertsSkeleton()
        }
    }
}

@Composable
private fun AlertsSkeleton() {
    Column(
        modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
    ) {
        repeat(SKELETON_ROWS) { Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space8)) }
    }
}

/** The small map's height, as the phone frame draws it. */
private val SMALL_MAP_HEIGHT = NhaSpacing.space24 + NhaSpacing.space10

/** The Arrives and Leaves columns, each a switch wide with room. */
private val SWITCH_COLUMN = NhaSpacing.space16 + NhaSpacing.space2

private const val NOT_SHARING_ALPHA = 0.55f
private const val SKELETON_ROWS = 3
