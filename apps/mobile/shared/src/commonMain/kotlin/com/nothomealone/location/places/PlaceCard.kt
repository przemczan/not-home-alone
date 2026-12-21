package com.nothomealone.location.places

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.StoredLink
import com.nothomealone.location.LocationEditPlaceRoute
import com.nothomealone.location.sharing.MemberAvatar
import com.nothomealone.location.sharing.namesOf
import com.nothomealone.members.Member
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_ellipsis
import com.nothomealone.resources.ic_info
import com.nothomealone.resources.ic_map_pin_off
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.ic_x
import com.nothomealone.resources.location_places_alerts_arrives
import com.nothomealone.resources.location_places_alerts_arrives_label
import com.nothomealone.resources.location_places_alerts_leaves
import com.nothomealone.resources.location_places_alerts_leaves_label
import com.nothomealone.resources.location_places_alerts_nobody
import com.nothomealone.resources.location_places_alerts_save_failed
import com.nothomealone.resources.location_places_card_close
import com.nothomealone.resources.location_places_card_each_picked
import com.nothomealone.resources.location_places_card_more
import com.nothomealone.resources.location_places_card_nothing_on
import com.nothomealone.resources.location_places_card_paused
import com.nothomealone.resources.location_places_card_radius
import com.nothomealone.resources.location_places_card_tell_me_when
import com.nothomealone.resources.location_places_delete_action
import com.nothomealone.resources.location_places_delete_body
import com.nothomealone.resources.location_places_delete_cancel
import com.nothomealone.resources.location_places_delete_confirm
import com.nothomealone.resources.location_places_delete_failed
import com.nothomealone.resources.location_places_delete_forbidden
import com.nothomealone.resources.location_places_delete_title
import com.nothomealone.resources.location_places_load_failed
import com.nothomealone.resources.location_places_place_edit
import com.nothomealone.resources.location_places_place_gone_body
import com.nothomealone.resources.location_places_place_gone_title
import com.nothomealone.resources.location_places_place_here_now
import com.nothomealone.resources.location_places_retry
import com.nothomealone.resources.location_places_sheet_nobody_here
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.ItemActionMenuItems
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.shell.itemactions.ItemActions
import com.nothomealone.shell.itemactions.rememberItemActions
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Chip
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.Menu
import com.nothomealone.ui.components.MenuItem
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/** B.4 right and B.6 saved: a place's card in the map's sheet: who is here, then Tell me when. */
@Composable
fun PlaceCard(
    placeId: String,
    navigator: ShellNavigator,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val viewModel: PlaceViewModel = koinViewModel(key = "location-place-$placeId") { parametersOf(placeId) }
    val itemActionRouter: ItemActionRouter = koinInject()
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val itemActions =
        (uiState.place as? LoadState.Content)?.data?.let { details ->
            rememberPlaceItemActions(details.place.id, details.place.name, navigator, snackbar, itemActionRouter)
        }
    LaunchedEffect(viewModel) {
        viewModel.notices.collect { notice ->
            when (notice) {
                PlaceNotice.Deleted -> onClose()
                is PlaceNotice.DeleteFailed -> launch { snackbar.show(getString(deleteFailedText(notice))) }
                PlaceNotice.AlertsFailed -> launch { snackbar.show(getString(Res.string.location_places_alerts_save_failed)) }
            }
        }
    }
    PlaceCardContent(
        uiState = uiState,
        actions =
            PlaceActions(
                onBack = onClose,
                onRefresh = viewModel::refresh,
                onEdit = { navigator.push(LocationEditPlaceRoute(placeId)) },
                onArrive = viewModel::onArrive,
                onLeave = viewModel::onLeave,
                onDelete = viewModel::onDelete,
                onDeleteConfirmed = viewModel::onDeleteConfirmed,
                onDeleteDismissed = viewModel::onDeleteDismissed,
            ),
        modifier = modifier,
        snackbar = snackbar,
        itemActions = itemActions,
    )
}

/** What the place's controls do: [PlaceCard] wires them; tests pass only those they follow. */
internal class PlaceActions(
    /** Close, or the back arrow. */
    val onBack: () -> Unit = {},
    /** "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onEdit: () -> Unit = {},
    val onArrive: (memberId: String, on: Boolean) -> Unit = { _, _ -> },
    val onLeave: (memberId: String, on: Boolean) -> Unit = { _, _ -> },
    val onDelete: () -> Unit = {},
    val onDeleteConfirmed: () -> Unit = {},
    val onDeleteDismissed: () -> Unit = {},
)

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

/** Why a delete was refused, as the snackbar says it. */
internal fun deleteFailedText(notice: PlaceNotice.DeleteFailed) =
    if (notice.forbidden) Res.string.location_places_delete_forbidden else Res.string.location_places_delete_failed

/**
 * The card as drawn (B.4 right): the place's tile, name and "Radius 150 m · Ola is here now" with Edit, More and Close
 * ([PlaceActions.onBack]), then "Tell me when" with a row per person, and what picking does. While it loads, a few
 * lines; on failure why, with Try again; once the place is gone, "This place is gone" with Close. Over it, the delete
 * confirm. It is as tall as its content and doesn't scroll itself, so the sheet holding it scrolls it.
 */
@Composable
internal fun PlaceCardContent(
    uiState: PlaceUiState,
    actions: PlaceActions,
    modifier: Modifier = Modifier,
    snackbar: SnackbarHostState = rememberSnackbarHostState(),
    itemActions: ItemActions? = null,
) {
    Box(modifier = modifier.fillMaxWidth().testTag("location-place-card")) {
        when (val place = uiState.place) {
            LoadState.Loading -> {
                AlertsSkeleton()
            }

            is LoadState.Error -> {
                CardLoadFailed(actions.onRefresh)
            }

            is LoadState.Content -> {
                val details = place.data
                if (details == null) {
                    PlaceGone(onClose = actions.onBack)
                } else {
                    Column(modifier = Modifier.fillMaxWidth()) {
                        PlaceCardHeader(details, uiState.deleting, actions, itemActions)
                        TellMeWhen(uiState.alerts, details.place.name, actions)
                    }
                }
            }
        }
        SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
    }
    (uiState.place as? LoadState.Content)?.data?.let { DeletePlaceDialog(it.place.name, uiState.askingToDelete, actions) }
    itemActions?.OpenSheet()
}

/** The place couldn't load: why, and Try again. */
@Composable
private fun CardLoadFailed(onRetry: suspend () -> Unit) {
    val scope = rememberCoroutineScope()
    Column(
        modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = stringResource(Res.string.location_places_load_failed),
            style = NhaTheme.typography.body,
            color = NhaTheme.colors.foreground,
        )
        Button(
            text = stringResource(Res.string.location_places_retry),
            onClick = { scope.launch { onRetry() } },
            variant = ButtonVariant.Secondary,
        )
    }
}

/** The card's head: a 48 dp tile, the name and its line, then Edit, More and Close. */
@Composable
private fun PlaceCardHeader(
    details: PlaceDetails,
    deleting: Boolean,
    actions: PlaceActions,
    itemActions: ItemActions?,
) {
    val place = details.place
    Row(
        modifier = Modifier.fillMaxWidth().padding(start = NhaSpacing.space4, end = NhaSpacing.space1, top = NhaSpacing.space1),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        PlaceTile(place.icon.drawable, size = NhaSpacing.space12)
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5)) {
            Text(
                text = place.name,
                style = NhaTheme.typography.cardTitle,
                color = NhaTheme.colors.foreground,
                modifier = Modifier.semantics { heading() },
            )
            HereNowText(
                here = details.hereNow.map { it.member },
                prefix = stringResource(Res.string.location_places_card_radius, radiusText(place.radiusMeters)),
                modifier = Modifier.testTag("location-place-line"),
            )
        }
        Row {
            if (details.mayEdit) {
                IconButton(
                    icon = Res.drawable.ic_pencil,
                    contentDescription = stringResource(Res.string.location_places_place_edit),
                    onClick = actions.onEdit,
                    modifier = Modifier.testTag("location-place-edit"),
                )
            }
            PlaceMoreMenu(details.mayDelete, deleting, actions, itemActions)
            IconButton(
                icon = Res.drawable.ic_x,
                contentDescription = stringResource(Res.string.location_places_card_close),
                onClick = actions.onBack,
                modifier = Modifier.testTag("location-place-close"),
            )
        }
    }
}

/** "[prefix] · Ola is here now", who is here in the info colour, or "[prefix] · Nobody's here" as the rest of the line. */
@Composable
internal fun hereNowLine(
    here: List<Member>,
    prefix: String? = null,
): AnnotatedString {
    val text =
        if (here.isEmpty()) {
            stringResource(Res.string.location_places_sheet_nobody_here)
        } else {
            pluralStringResource(Res.plurals.location_places_place_here_now, here.size, namesOf(here))
        }
    val someone = SpanStyle(color = NhaTheme.colors.infoForeground, fontWeight = NhaFontWeight.weightMedium)
    return buildAnnotatedString {
        if (prefix != null) append(prefix + LINE_SEPARATOR)
        if (here.isEmpty()) append(text) else withStyle(someone) { append(text) }
    }
}

/** [hereNowLine] as a muted line under a place's name. */
@Composable
internal fun HereNowText(
    here: List<Member>,
    modifier: Modifier = Modifier,
    prefix: String? = null,
) {
    Text(
        text = hereNowLine(here, prefix),
        style = NhaTheme.typography.bodySm,
        color = NhaTheme.colors.mutedForeground,
        modifier = modifier,
    )
}

/**
 * The ellipsis menu: the actions other modules offer on the place, such as Send to chat, then "Delete place" for
 * whoever may delete it; nothing when it would be empty.
 */
@Composable
private fun PlaceMoreMenu(
    mayDelete: Boolean,
    deleting: Boolean,
    actions: PlaceActions,
    itemActions: ItemActions?,
) {
    val offered = itemActions?.takeIf { it.menuItems.isNotEmpty() }
    if (!mayDelete && offered == null) return
    var open by remember { mutableStateOf(false) }
    Menu(
        expanded = open,
        onExpandedChange = { open = it },
        modifier = Modifier.testTag("location-place-more"),
        anchor = {
            IconButton(
                icon = Res.drawable.ic_ellipsis,
                contentDescription = stringResource(Res.string.location_places_card_more),
                onClick = { open = !open },
            )
        },
    ) {
        if (offered != null) ItemActionMenuItems(offered, onPick = { open = false })
        if (mayDelete) {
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

/**
 * "Tell me when": a row per person with Arrives and Leaves chips, then what picking does: a notification for each one
 * picked, or, with none picked yet, that nothing is on until one is.
 */
@Composable
internal fun TellMeWhen(
    alerts: LoadState<List<AlertRow>>,
    placeName: String,
    actions: PlaceActions,
) {
    Column(modifier = Modifier.fillMaxWidth()) {
        Overline(stringResource(Res.string.location_places_card_tell_me_when))
        when (alerts) {
            is LoadState.Content -> {
                if (alerts.data.isEmpty()) {
                    NoteLine(stringResource(Res.string.location_places_alerts_nobody))
                } else {
                    alerts.data.forEach { row -> key(row.member.id) { TellMeWhenRow(row, placeName, actions) } }
                    // A just-added place has nothing on, for whoever added it too (B.6).
                    val anyOn = alerts.data.any { it.onArrive || it.onLeave }
                    NoteLine(
                        stringResource(
                            if (anyOn) Res.string.location_places_card_each_picked else Res.string.location_places_card_nothing_on,
                        ),
                        modifier = Modifier.testTag("location-place-note"),
                    )
                }
            }

            is LoadState.Error -> {
                NoteLine(stringResource(Res.string.location_places_load_failed))
            }

            LoadState.Loading -> {
                AlertsSkeleton()
            }
        }
    }
}

/** A section's overline, as the sheet's: "TELL ME WHEN". */
@Composable
internal fun Overline(
    text: String,
    modifier: Modifier = Modifier,
) {
    Text(
        text = text.uppercase(),
        style = NhaTheme.typography.overline,
        color = NhaTheme.colors.subtleForeground,
        modifier =
            modifier
                .fillMaxWidth()
                .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space3, bottom = NhaSpacing.space1)
                .semantics { heading() },
    )
}

/**
 * One person's row: their avatar and name, "Paused" and dimmed while they don't share with the member, and the Arrives
 * and Leaves chips, which still work then, as the alert is kept for when they share again.
 */
@Composable
private fun TellMeWhenRow(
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
                .padding(start = NhaSpacing.space4, end = NhaSpacing.space2)
                .testTag("location-alert-${member.id}"),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(
            modifier = Modifier.weight(1f).alpha(if (row.sharesWithYou) 1f else NOT_SHARING_ALPHA),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            MemberAvatar(member, AvatarSize.Sm)
            Column {
                Text(
                    text = member.displayName,
                    style = NhaTheme.typography.body,
                    fontWeight = NhaFontWeight.weightMedium,
                    color = NhaTheme.colors.foreground,
                    singleLine = true,
                )
                if (!row.sharesWithYou) {
                    Text(
                        text = stringResource(Res.string.location_places_card_paused),
                        style = NhaTheme.typography.bodySm,
                        color = NhaTheme.colors.mutedForeground,
                    )
                }
            }
        }
        val arrives = stringResource(Res.string.location_places_alerts_arrives_label, member.displayName, placeName)
        val leaves = stringResource(Res.string.location_places_alerts_leaves_label, member.displayName, placeName)
        Chip(
            text = stringResource(Res.string.location_places_alerts_arrives),
            selected = row.onArrive,
            onSelectedChange = { on -> actions.onArrive(member.id, on) },
            modifier = Modifier.semantics { contentDescription = arrives }.testTag("location-alert-${member.id}-arrive"),
        )
        Chip(
            text = stringResource(Res.string.location_places_alerts_leaves),
            selected = row.onLeave,
            onSelectedChange = { on -> actions.onLeave(member.id, on) },
            modifier = Modifier.semantics { contentDescription = leaves }.testTag("location-alert-${member.id}-leave"),
        )
    }
}

/** A muted line with the info icon, as the card ends. */
@Composable
private fun NoteLine(
    text: String,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        Icon(
            icon = Res.drawable.ic_info,
            contentDescription = null,
            size = NhaSpacing.space4,
            tint = NhaTheme.colors.subtleForeground,
            modifier = Modifier.padding(top = NhaSpacing.space0Point5),
        )
        Text(text = text, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground)
    }
}

/** "Delete School?": everyone's alerts for it go with it. */
@Composable
internal fun DeletePlaceDialog(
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

/** The place was deleted, or the link is wrong; Close when given [onClose]. */
@Composable
internal fun PlaceGone(onClose: (() -> Unit)? = null) {
    Column(modifier = Modifier.fillMaxWidth().padding(top = NhaSpacing.space6)) {
        EmptyState(
            icon = Res.drawable.ic_map_pin_off,
            title = stringResource(Res.string.location_places_place_gone_title),
            text = stringResource(Res.string.location_places_place_gone_body),
            modifier = Modifier.fillMaxWidth().testTag("location-place-gone"),
            action =
                onClose?.let { close ->
                    {
                        Button(
                            text = stringResource(Res.string.location_places_card_close),
                            onClick = close,
                            variant = ButtonVariant.Secondary,
                        )
                    }
                },
        )
    }
}

/** A few rows' worth of lines, while the alerts first load. */
@Composable
internal fun AlertsSkeleton() {
    SkeletonGroup {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) {
            repeat(SKELETON_ROWS) { Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space8)) }
        }
    }
}

private const val NOT_SHARING_ALPHA = 0.55f
private const val SKELETON_ROWS = 3
