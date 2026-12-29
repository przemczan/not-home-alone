package com.nothomealone.shell

import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.notifications.Notification
import com.nothomealone.notifications.rememberNotificationText
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_members_title
import com.nothomealone.resources.common_item_actions_needs_connection
import com.nothomealone.resources.common_nav_more
import com.nothomealone.resources.common_nav_settings
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_layout_dashboard
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_settings
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.mobile_catalogue_open
import com.nothomealone.resources.mobile_shell_bar_edit
import com.nothomealone.resources.mobile_shell_more_nothing_new
import com.nothomealone.resources.mobile_shell_more_profile
import com.nothomealone.resources.mobile_shell_more_profile_in_family
import com.nothomealone.resources.mobile_shell_more_waiting
import com.nothomealone.resources.notifications_page_title
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Count
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionTile
import com.nothomealone.ui.components.OptionTiles
import com.nothomealone.ui.components.RowArrow
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SwapDragState
import com.nothomealone.ui.components.SwapLift
import com.nothomealone.ui.components.SwapTiles
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.swapCell
import com.nothomealone.ui.theme.memberColor
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** What More's rows and tiles open; null for one this shell or this member doesn't have. */
internal class MorePanelActions(
    val onOpenProfile: (() -> Unit)?,
    val onOpenNotifications: () -> Unit,
    val onOpenModule: (moduleKey: String) -> Unit,
    val onOpenMembers: (() -> Unit)?,
    val onOpenSettings: (() -> Unit)?,
    /** Set in the debug build only. */
    val onOpenComponentCatalogue: (() -> Unit)?,
)

/** How the member gets from More to editing the bar: by its row, or by holding a tile. */
internal class BarEditStart(
    /** Without a connection the row says so, and holding does nothing. */
    val enabled: Boolean,
    val drag: SwapDragState,
    val onStart: () -> Unit,
) {
    /** For a module's tile, or its tab in the bar: holding it starts the editing with it lifted. */
    fun held(
        module: String,
        inBar: Boolean = false,
    ): Modifier = if (enabled) Modifier.swapCell(drag, module, inStrip = inBar) else Modifier
}

/**
 * More, opened from the tabs: who is signed in, which opens their profile with Sign out; the notifications; then a tile
 * for each of the [modules] not in the bar and Members for a Parent; Edit bar; and Settings. Opening one closes the panel.
 */
@Composable
internal fun morePanel(
    session: SessionState.SignedIn,
    unreadNotifications: Int,
    newestNotification: Notification?,
    modules: List<ModuleEntry>,
    settings: AccountScreenEntry?,
    /** Null where the bar has no order to change. */
    editBar: BarEditStart?,
    actions: MorePanelActions,
    onClose: () -> Unit,
): DockPanel =
    DockPanel(
        key = MORE_PANEL,
        title = stringResource(Res.string.common_nav_more),
        onClose = onClose,
        standsOnTabs = true,
        swap = editBar?.takeIf { it.enabled }?.let(::holdToEdit),
    ) {
        val moduleTiles =
            modules.map { module ->
                key(module.key) {
                    OptionTile(
                        label = stringResource(module.tab.label),
                        icon = module.tab.icon,
                        count = countOf(module.unreadCount),
                        modifier = editBar?.held(module.key) ?: Modifier,
                        onClick = closeThen { actions.onOpenModule(module.key) },
                    )
                }
            }
        val members =
            actions.onOpenMembers?.takeIf { session.member.role == MemberRole.Parent }?.let {
                OptionTile(label = stringResource(Res.string.accounts_members_title), icon = Res.drawable.ic_users, onClick = closeThen(it))
            }
        MemberRow(session, onClick = actions.onOpenProfile?.let { closeThen(it) })
        NotificationsRow(unreadNotifications, newestNotification, onClick = closeThen(actions.onOpenNotifications))
        OptionTiles(moduleTiles + listOfNotNull(members))
        editBar?.let { EditBarRow(it) }
        actions.onOpenSettings?.let { SettingsRow(countOf(settings?.unreadCount), onClick = closeThen(it)) }
        actions.onOpenComponentCatalogue?.let {
            OptionRow(
                text = stringResource(Res.string.mobile_catalogue_open),
                icon = Res.drawable.ic_layout_dashboard,
                onClick = closeThen(it),
            )
        }
    }

/** Nothing swaps in More itself: the editor takes the lifted tile over at once. */
private fun holdToEdit(start: BarEditStart) =
    SwapTiles(
        state = start.drag,
        lift = SwapLift.OnHold,
        canSwap = { _, _ -> false },
        onLift = { start.onStart() },
        onSwap = { _, _ -> },
        face = { null },
    )

@Composable
private fun EditBarRow(start: BarEditStart) =
    OptionRow(
        text = stringResource(Res.string.mobile_shell_bar_edit),
        icon = Res.drawable.ic_pencil,
        onClick = start.onStart,
        supporting = if (start.enabled) null else stringResource(Res.string.common_item_actions_needs_connection),
        enabled = start.enabled,
    )

@Composable
private fun SettingsRow(
    unread: Int,
    onClick: () -> Unit,
) = OptionRow(
    text = stringResource(Res.string.common_nav_settings),
    icon = Res.drawable.ic_settings,
    onClick = onClick,
    trailing = if (unread > 0) ({ Count(unread) }) else null,
)

/** The notifications: what the [newest] unread one says and how many there are, or only how many while it isn't known. */
@Composable
private fun NotificationsRow(
    unread: Int,
    newest: Notification?,
    onClick: () -> Unit,
) {
    val newestText = newest?.takeIf { unread > 0 }?.let { rememberNotificationText(it) }
    ScreenRow(
        title = stringResource(Res.string.notifications_page_title),
        supporting =
            when {
                newestText != null -> newestText.title
                unread > 0 -> pluralStringResource(Res.plurals.mobile_shell_more_waiting, unread, unread)
                else -> stringResource(Res.string.mobile_shell_more_nothing_new)
            },
        lead = { LeadTile(Res.drawable.ic_bell, accent = unread > 0) },
        trailing = {
            when {
                unread == 0 -> RowArrow()

                newestText != null -> Count(unread)

                // The second line says the count already.
                else -> Count(unread, Modifier.clearAndSetSemantics {})
            }
        },
        onClick = onClick,
    )
}

@Composable
private fun MemberRow(
    session: SessionState.SignedIn,
    onClick: (() -> Unit)?,
) {
    val member = session.member
    val family = session.family.name
    ScreenRow(
        title = member.displayName,
        supporting =
            if (family != null) {
                stringResource(Res.string.mobile_shell_more_profile_in_family, family)
            } else {
                stringResource(Res.string.mobile_shell_more_profile)
            },
        lead = {
            Avatar(
                name = member.displayName,
                color = memberColor(member.colour),
                size = AvatarSize.Md,
                photoUrl = member.avatarUrl?.let { session.server.origin + it },
                modifier = Modifier.clearAndSetSemantics {},
            )
        },
        trailing = { RowArrow() },
        onClick = onClick,
    )
}

private const val MORE_PANEL = "more"
