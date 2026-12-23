package com.nothomealone.admin.member

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.data.ModulePermission
import com.nothomealone.admin.modules.moduleName
import com.nothomealone.auth.MemberRole
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_member_mobile_edit_about
import com.nothomealone.resources.accounts_member_mobile_may_do_in_it
import com.nothomealone.resources.accounts_member_mobile_not_shown
import com.nothomealone.resources.accounts_member_mobile_not_shown_about
import com.nothomealone.resources.accounts_member_mobile_save_permission
import com.nothomealone.resources.accounts_member_mobile_usual_for_child
import com.nothomealone.resources.accounts_member_mobile_usual_for_parent
import com.nothomealone.resources.accounts_member_mobile_view_about
import com.nothomealone.resources.accounts_member_permissions_levels_edit
import com.nothomealone.resources.accounts_member_permissions_levels_view
import com.nothomealone.resources.ic_eye
import com.nothomealone.resources.ic_eye_off
import com.nothomealone.resources.ic_pencil
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PickRow
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** What the member may do in the module of [moduleKey], one of three, and what is usual for their role. */
@Composable
internal fun permissionPanel(
    uiState: MemberUiState,
    member: AdminMember,
    moduleKey: String,
    actions: MemberActions,
    onClose: () -> Unit,
): DockPanel? {
    val saved = uiState.permissionOn(moduleKey) ?: return null
    val title = moduleName(moduleKey)
    var picked by remember(moduleKey, saved.permission) { mutableStateOf(saved.permission) }
    val changed = picked != saved.permission
    val saving = MemberWork.Permissions in uiState.working
    return DockPanel(
        key = MemberPanel.Permission(moduleKey),
        title = title,
        onClose = onClose,
        hasUnsavedChanges = changed && !saving,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.accounts_member_mobile_save_permission),
                onClick = { if (changed) actions.onSavePermission(moduleKey, picked) else onClose() },
                busy = saving,
            )
        },
    ) {
        PanelTitle(title, supporting = stringResource(Res.string.accounts_member_mobile_may_do_in_it, member.displayName))
        ModulePermission.entries.forEach { permission ->
            PickRow(
                text = permissionName(permission),
                picked = permission == picked,
                onPick = { picked = permission },
                supporting = stringResource(permission.about),
                icon = permission.icon,
                enabled = !saving,
            )
        }
        PanelHint(
            stringResource(
                when (member.role) {
                    MemberRole.Parent -> Res.string.accounts_member_mobile_usual_for_parent
                    MemberRole.Child -> Res.string.accounts_member_mobile_usual_for_child
                },
                permissionName(saved.roleDefault),
            ),
        )
    }
}

@Composable
internal fun permissionName(permission: ModulePermission): String =
    stringResource(
        when (permission) {
            ModulePermission.Edit -> Res.string.accounts_member_permissions_levels_edit
            ModulePermission.View -> Res.string.accounts_member_permissions_levels_view
            ModulePermission.None -> Res.string.accounts_member_mobile_not_shown
        },
    )

private val ModulePermission.about: StringResource
    get() =
        when (this) {
            ModulePermission.Edit -> Res.string.accounts_member_mobile_edit_about
            ModulePermission.View -> Res.string.accounts_member_mobile_view_about
            ModulePermission.None -> Res.string.accounts_member_mobile_not_shown_about
        }

private val ModulePermission.icon: DrawableResource
    get() =
        when (this) {
            ModulePermission.Edit -> Res.drawable.ic_pencil
            ModulePermission.View -> Res.drawable.ic_eye
            ModulePermission.None -> Res.drawable.ic_eye_off
        }
