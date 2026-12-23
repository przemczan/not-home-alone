package com.nothomealone.admin

import androidx.compose.runtime.Composable
import com.nothomealone.auth.MemberRole
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_roles_child
import com.nothomealone.resources.accounts_roles_parent
import org.jetbrains.compose.resources.stringResource

/** "Parent" or "Child", as `accounts.roles`. */
@Composable
internal fun roleName(role: MemberRole): String =
    stringResource(
        when (role) {
            MemberRole.Parent -> Res.string.accounts_roles_parent
            MemberRole.Child -> Res.string.accounts_roles_child
        },
    )
