package com.nothomealone.admin.member

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import com.composeunstyled.Text
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.data.ModulePermission
import com.nothomealone.admin.modules.moduleLabel
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_member_permissions_differs
import com.nothomealone.resources.accounts_member_permissions_intro
import com.nothomealone.resources.accounts_member_permissions_levels_edit
import com.nothomealone.resources.accounts_member_permissions_levels_none
import com.nothomealone.resources.accounts_member_permissions_levels_view
import com.nothomealone.resources.accounts_member_permissions_load_failed
import com.nothomealone.resources.accounts_member_permissions_loading
import com.nothomealone.resources.accounts_member_permissions_no_modules
import com.nothomealone.resources.accounts_member_permissions_reset
import com.nothomealone.resources.accounts_member_permissions_role_default
import com.nothomealone.resources.accounts_member_permissions_save
import com.nothomealone.resources.accounts_member_permissions_unsaved
import com.nothomealone.resources.ic_layout_dashboard
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.BadgeTone
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/**
 * Permissions (design 14.5): Edit, View or None for each module that is on, with the role's default under its
 * name; one that differs has "Differs from default" and "Reset to default", and its row is tinted until saved.
 * The changes wait for the bar at the bottom.
 */
@Composable
internal fun PermissionsTab(
    uiState: MemberUiState,
    member: AdminMember,
    actions: MemberActions,
) {
    ScreenState(
        state = uiState.permissions,
        errorTitle = stringResource(Res.string.accounts_member_permissions_load_failed),
        onRetry = actions.onRefresh,
        skeleton = { PermissionsSkeleton() },
        isEmpty = { it.isEmpty() },
        empty = {
            EmptyState(
                icon = Res.drawable.ic_layout_dashboard,
                title = stringResource(Res.string.accounts_member_permissions_no_modules),
                text = stringResource(Res.string.accounts_member_permissions_intro, member.displayName),
                modifier = Modifier.fillMaxWidth(),
            )
        },
    ) {
        RefreshableLists(onRefresh = actions.onRefresh) {
            LazyColumn(
                modifier = Modifier.fillMaxSize().testTag("member-permissions"),
                contentPadding = PaddingValues(bottom = NhaSpacing.space4),
            ) {
                item(key = "intro") {
                    Text(
                        text = stringResource(Res.string.accounts_member_permissions_intro, member.displayName),
                        style = NhaTheme.typography.bodySm,
                        color = NhaTheme.colors.mutedForeground,
                        modifier = Modifier.padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
                    )
                }
                items(uiState.permissionRows, key = { it.moduleKey }) { row ->
                    PermissionRowItem(
                        row = row,
                        enabled = !uiState.savingPermissions,
                        onPicked = { actions.onPermissionPicked(row.moduleKey, it) },
                        onReset = { actions.onPermissionReset(row.moduleKey) },
                    )
                }
            }
        }
    }
}

@Composable
private fun PermissionRowItem(
    row: PermissionRow,
    enabled: Boolean,
    onPicked: (ModulePermission) -> Unit,
    onReset: () -> Unit,
) {
    val colors = NhaTheme.colors
    val labels = ModulePermission.entries.associateWith { permissionName(it) }
    Column(
        modifier =
            Modifier
                .fillMaxWidth()
                .background(if (row.unsaved) colors.brandSubtle else Color.Transparent)
                .padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space3)
                .testTag("permission-${row.moduleKey}"),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = moduleLabel(row.moduleKey).name?.let { stringResource(it) } ?: row.moduleKey,
                style = NhaTheme.typography.body,
                color = colors.foreground,
                modifier = Modifier.weight(1f, fill = false),
            )
            if (row.differs) {
                Badge(
                    text = stringResource(Res.string.accounts_member_permissions_differs),
                    tone = BadgeTone.Warning,
                    modifier = Modifier.testTag("permission-${row.moduleKey}-differs"),
                )
            }
        }
        SegmentedControl(
            options = ModulePermission.entries,
            selected = row.permission,
            onSelectedChange = onPicked,
            optionLabel = { labels.getValue(it) },
            enabled = enabled,
            modifier = Modifier.fillMaxWidth(),
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = stringResource(Res.string.accounts_member_permissions_role_default, permissionName(row.roleDefault)),
                style = NhaTheme.typography.bodySm,
                color = colors.mutedForeground,
                modifier = Modifier.weight(1f),
            )
            if (row.differs) {
                Button(
                    text = stringResource(Res.string.accounts_member_permissions_reset),
                    onClick = onReset,
                    variant = ButtonVariant.Ghost,
                    enabled = enabled,
                    modifier = Modifier.testTag("permission-${row.moduleKey}-reset"),
                )
            }
        }
    }
}

/** "N changes not saved" with "Save permissions", at the bottom while any change waits. */
@Composable
internal fun UnsavedPermissionsBar(
    count: Int,
    saving: Boolean,
    onSave: () -> Unit,
) {
    val colors = NhaTheme.colors
    Column(modifier = Modifier.fillMaxWidth().background(colors.card)) {
        Row(modifier = Modifier.fillMaxWidth().height(NhaBorderWidth.borderWidth).background(colors.border)) {}
        Row(
            modifier =
                Modifier
                    .fillMaxWidth()
                    .windowInsetsPadding(WindowInsets.navigationBars)
                    .padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space3)
                    .testTag("permissions-unsaved"),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = pluralStringResource(Res.plurals.accounts_member_permissions_unsaved, count, count),
                style = NhaTheme.typography.body,
                color = colors.foreground,
                modifier = Modifier.weight(1f),
            )
            Button(
                text = stringResource(Res.string.accounts_member_permissions_save),
                onClick = onSave,
                loading = saving,
                modifier = Modifier.testTag("permissions-save"),
            )
        }
    }
}

@Composable
private fun permissionName(permission: ModulePermission): String =
    stringResource(
        when (permission) {
            ModulePermission.Edit -> Res.string.accounts_member_permissions_levels_edit
            ModulePermission.View -> Res.string.accounts_member_permissions_levels_view
            ModulePermission.None -> Res.string.accounts_member_permissions_levels_none
        },
    )

@Composable
private fun PermissionsSkeleton() {
    SkeletonGroup(contentDescription = stringResource(Res.string.accounts_member_permissions_loading)) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space5),
        ) {
            repeat(SKELETON_ROWS) {
                Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                    Skeleton(modifier = Modifier.fillMaxWidth(NAME_WIDTH).height(NhaSpacing.space4))
                    Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space10))
                }
            }
        }
    }
}

private const val SKELETON_ROWS = 4
private const val NAME_WIDTH = 0.4f
