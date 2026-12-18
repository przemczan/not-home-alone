package com.nothomealone.shell

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_admin
import com.nothomealone.resources.accounts_roles_child
import com.nothomealone.resources.accounts_roles_parent
import com.nothomealone.resources.common_account_menu_profile
import com.nothomealone.resources.common_nav_more
import com.nothomealone.resources.common_nav_settings
import com.nothomealone.resources.common_sign_out
import com.nothomealone.resources.common_sign_out_confirm_cancel
import com.nothomealone.resources.common_sign_out_confirm_title
import com.nothomealone.resources.common_sign_out_confirm_unsent_changes_will_be_lost
import com.nothomealone.resources.ic_layout_dashboard
import com.nothomealone.resources.ic_log_out
import com.nothomealone.resources.ic_settings
import com.nothomealone.resources.ic_user
import com.nothomealone.resources.mobile_catalogue_open
import com.nothomealone.resources.mobile_shell_account_signed_in_to
import com.nothomealone.resources.mobile_shell_more_settings_supporting
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Count
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.ListRowChevron
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/**
 * Design 2.1: the [modules] that don't fit the bar, then Settings, each with its count. A module opens at
 * its tab root, with More shown active; Settings is pushed over the current tab.
 */
@Composable
internal fun MoreSheet(
    state: BottomSheetState,
    modules: List<ModuleEntry>,
    settings: AccountScreenEntry?,
    onOpenModule: (moduleKey: String) -> Unit,
    onOpenSettings: () -> Unit,
) {
    val scope = rememberCoroutineScope()

    fun closeThen(open: () -> Unit) {
        open()
        scope.launch { state.hide() }
    }
    BottomSheet(state = state, onDismiss = {}, title = stringResource(Res.string.common_nav_more)) {
        modules.forEach { module ->
            val tab = module.tab ?: return@forEach
            key(module.key) {
                val count = countOf(module.unreadCount)
                SheetRow(
                    title = stringResource(tab.label),
                    icon = tab.icon,
                    supportingText =
                        tab.moreSupporting
                            ?.takeIf { count > 0 }
                            ?.invoke(count),
                    count = count,
                    onClick = { closeThen { onOpenModule(module.key) } },
                )
            }
        }
        if (settings != null) {
            SheetRow(
                title = stringResource(Res.string.common_nav_settings),
                icon = Res.drawable.ic_settings,
                supportingText = stringResource(Res.string.mobile_shell_more_settings_supporting),
                count = countOf(settings.unreadCount),
                onClick = { closeThen(onOpenSettings) },
            )
        }
    }
}

/**
 * Design 2.2: who is signed in, to which family and server, then Profile, Settings and Sign out. Sign out
 * asks first only while changes wait to be sent (design 4.4). [onOpenComponentCatalogue] is set in the
 * debug build only.
 */
@Composable
internal fun AccountSheet(
    state: BottomSheetState,
    session: SessionState.SignedIn,
    onOpenProfile: (() -> Unit)?,
    onOpenSettings: (() -> Unit)?,
    onOpenComponentCatalogue: (() -> Unit)?,
    authRepository: AuthRepository,
) {
    val scope = rememberCoroutineScope()
    var unsentChanges by remember { mutableIntStateOf(0) }

    fun closeThen(open: () -> Unit) {
        open()
        scope.launch { state.hide() }
    }

    fun signOut() {
        scope.launch {
            state.hide()
            authRepository.signOut()
        }
    }
    BottomSheet(state = state, onDismiss = {}) {
        AccountHeader(session)
        onOpenProfile?.let {
            SheetRow(
                title = stringResource(Res.string.common_account_menu_profile),
                icon = Res.drawable.ic_user,
                onClick = { closeThen(it) },
            )
        }
        onOpenSettings?.let {
            SheetRow(title = stringResource(Res.string.common_nav_settings), icon = Res.drawable.ic_settings, onClick = { closeThen(it) })
        }
        onOpenComponentCatalogue?.let {
            SheetRow(
                title = stringResource(Res.string.mobile_catalogue_open),
                icon = Res.drawable.ic_layout_dashboard,
                onClick = { closeThen(it) },
            )
        }
        ListRow(
            title = stringResource(Res.string.common_sign_out),
            leading = { Icon(icon = Res.drawable.ic_log_out, contentDescription = null, tint = NhaTheme.colors.destructiveText) },
            onClick = {
                scope.launch {
                    val queued = authRepository.queuedChanges()
                    if (queued == 0) signOut() else unsentChanges = queued
                }
            },
        )
    }
    SignOutDialog(
        unsentChanges = unsentChanges,
        onSignOut = {
            unsentChanges = 0
            signOut()
        },
        onStaySignedIn = { unsentChanges = 0 },
    )
}

/** Design 4.4: "Sign out?" while [unsentChanges] wait to be sent, in the web's words; hidden at 0. */
@Composable
internal fun SignOutDialog(
    unsentChanges: Int,
    onSignOut: () -> Unit,
    onStaySignedIn: () -> Unit,
) {
    Dialog(
        visible = unsentChanges > 0,
        title = stringResource(Res.string.common_sign_out_confirm_title),
        text = pluralStringResource(Res.plurals.common_sign_out_confirm_unsent_changes_will_be_lost, unsentChanges, unsentChanges),
        confirm = DialogAction(stringResource(Res.string.common_sign_out), onSignOut),
        dismiss = DialogAction(stringResource(Res.string.common_sign_out_confirm_cancel), onStaySignedIn),
        destructive = true,
    )
}

/** The member's avatar and name, their role and family, and the server they're signed in to. */
@Composable
private fun AccountHeader(session: SessionState.SignedIn) {
    val member = session.member
    val details =
        listOfNotNull(
            member.role?.let {
                stringResource(
                    if (it ==
                        MemberRole.Parent
                    ) {
                        Res.string.accounts_roles_parent
                    } else {
                        Res.string.accounts_roles_child
                    },
                )
            },
            if (member.isAdmin) stringResource(Res.string.accounts_admin) else null,
            session.family.name,
        ).joinToString(" · ")
    Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space3),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Avatar(
            name = member.displayName,
            color = memberColor(member.colour),
            size = AvatarSize.Lg,
            photoUrl = member.avatarUrl?.let { session.server.origin + it },
            modifier = Modifier.clearAndSetSemantics {},
        )
        Column(modifier = Modifier.weight(1f)) {
            Text(text = member.displayName, style = NhaTheme.typography.sectionTitle, color = NhaTheme.colors.foreground)
            if (details.isNotEmpty()) {
                Text(text = details, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground)
            }
            Text(
                text = stringResource(Res.string.mobile_shell_account_signed_in_to, session.server.host),
                style = NhaTheme.typography.bodySm,
                color = NhaTheme.colors.subtleForeground,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun SheetRow(
    title: String,
    icon: DrawableResource,
    onClick: () -> Unit,
    supportingText: String? = null,
    count: Int = 0,
) {
    ListRow(
        title = title,
        supportingText = supportingText,
        leading = { Icon(icon = icon, contentDescription = null, tint = NhaTheme.colors.mutedForeground) },
        trailing = { if (count > 0) Count(count = count) else ListRowChevron() },
        onClick = onClick,
    )
}
